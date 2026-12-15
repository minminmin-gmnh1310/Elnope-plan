use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};

use crate::models::{
    BackupSnapshotMeta, BootstrapState, CanvasViewport, DependencyEdgeRecord, NodeReferenceLink,
    Position2D, PriorityDefinition, ProjectBundle, ProjectRecord, ProjectSummary,
    RoadmapNodeRecord, SubtaskRecord, WorkspaceRestorePayload,
};

const MIGRATION_V1: &str = r#"
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    json_payload TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'Network',
    color TEXT NOT NULL DEFAULT 'purple',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0,
    is_template INTEGER NOT NULL DEFAULT 0,
    dependency_mode TEXT NOT NULL DEFAULT 'soft',
    priorities_json TEXT NOT NULL,
    viewport_x REAL NOT NULL DEFAULT 0,
    viewport_y REAL NOT NULL DEFAULT 0,
    viewport_zoom REAL NOT NULL DEFAULT 0.9,
    settings_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_opened_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nodes (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'BookOpen',
    color TEXT NOT NULL DEFAULT 'purple',
    status TEXT NOT NULL DEFAULT 'not_started',
    manual_completed INTEGER NOT NULL DEFAULT 0,
    position_x REAL NOT NULL DEFAULT 0,
    position_y REAL NOT NULL DEFAULT 0,
    references_text TEXT NOT NULL DEFAULT '',
    references_json TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    deadline TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nodes_project ON nodes(project_id, sort_order);

CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    completed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'todo',
    priority TEXT NOT NULL DEFAULT 'A',
    notes TEXT NOT NULL DEFAULT '',
    reference_url TEXT NOT NULL DEFAULT '',
    deadline TEXT,
    estimated_minutes INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subtasks_project ON subtasks(project_id);
CREATE INDEX IF NOT EXISTS idx_subtasks_node ON subtasks(node_id, sort_order);

CREATE TABLE IF NOT EXISTS edges (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    source_node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    target_node_id TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(project_id, source_node_id, target_node_id),
    CHECK(source_node_id <> target_node_id)
);

CREATE INDEX IF NOT EXISTS idx_edges_project ON edges(project_id);
"#;

const MIGRATION_V2: &str = r#"
ALTER TABLE subtasks ADD COLUMN required INTEGER NOT NULL DEFAULT 0 CHECK(required IN (0,1));
ALTER TABLE edges ADD COLUMN source_handle TEXT NOT NULL DEFAULT '';
ALTER TABLE edges ADD COLUMN target_handle TEXT NOT NULL DEFAULT '';
ALTER TABLE edges ADD COLUMN dependency_type TEXT CHECK(dependency_type IN ('soft','hard'));
ALTER TABLE edges ADD COLUMN requirement TEXT NOT NULL DEFAULT 'all' CHECK(requirement IN ('all','required','s-tier','threshold'));
ALTER TABLE edges ADD COLUMN threshold INTEGER CHECK(threshold BETWEEN 1 AND 100);
UPDATE edges SET source_handle='out:'||id, target_handle='in:'||id;
"#;

// Match only original sample endpoints. Never reconstruct missing edges or touch later additions.
const UPGRADE_SEED_RULES: &str = r#"
WITH sample AS (
 SELECT json_extract(value,'$.id') AS key, json_extract(value,'$.title') AS title
 FROM json_each(?1,'$.nodes')
), original AS (
 SELECT n.id,n.project_id,sample.key,p.created_at
 FROM nodes n JOIN projects p ON n.project_id=p.id JOIN sample ON n.title=sample.title
 WHERE p.name=json_extract(?1,'$.project.name') AND n.created_at=p.created_at
)
UPDATE edges SET requirement='s-tier' WHERE id IN (
 SELECT e.id FROM edges e
 JOIN original a ON a.id=e.source_node_id AND e.created_at=a.created_at
 JOIN original b ON b.id=e.target_node_id AND a.project_id=b.project_id
 JOIN json_each(?1,'$.edges') j ON json_extract(j.value,'$.source')=a.key AND json_extract(j.value,'$.target')=b.key
 WHERE a.project_id IN (SELECT project_id FROM original GROUP BY project_id HAVING count(DISTINCT key)=(SELECT count(*) FROM sample))
);
"#;

fn validate_bundle(bundle: &ProjectBundle) -> Result<(), String> {
    use std::collections::{HashMap, HashSet};
    let project = &bundle.project;
    let mut degrees = HashMap::new();
    let mut children = HashMap::<&str, Vec<&str>>::new();
    let mut pairs = HashSet::new();
    if !matches!(project.dependency_mode.as_str(), "soft" | "hard") {
        return Err("Chế độ phụ thuộc không hợp lệ".into());
    }
    for n in &bundle.nodes {
        if n.project_id != project.id || degrees.insert(n.id.as_str(), 0usize).is_some() {
            return Err("Node sai dự án hoặc trùng mã".into());
        }
    }
    for t in &bundle.subtasks {
        if t.project_id != project.id || !degrees.contains_key(t.node_id.as_str()) {
            return Err("Nhiệm vụ không thuộc dự án".into());
        }
    }
    for e in &bundle.edges {
        let (a, b) = (e.source_node_id.as_str(), e.target_node_id.as_str());
        let valid_rule = match e.requirement.as_str() {
            "threshold" => matches!(e.threshold, Some(1..=100)),
            "all" | "required" | "s-tier" => e.threshold.is_none(),
            _ => false,
        };
        if e.project_id != project.id
            || e.id.is_empty()
            || e.source_handle != format!("out:{}", e.id)
            || e.target_handle != format!("in:{}", e.id)
            || !valid_rule
            || !matches!(e.dependency_type.as_deref(), None | Some("hard" | "soft"))
            || !degrees.contains_key(a)
            || !degrees.contains_key(b)
            || !pairs.insert((a, b))
        {
            return Err(format!("Kết nối không hợp lệ: {}", e.id));
        }
        *degrees.get_mut(b).unwrap() += 1;
        children.entry(a).or_default().push(b);
    }
    let mut stack: Vec<_> = degrees
        .iter()
        .filter_map(|(&id, &d)| (d == 0).then_some(id))
        .collect();
    let mut visited = 0;
    while let Some(id) = stack.pop() {
        visited += 1;
        for &next in children.get(id).into_iter().flatten() {
            let count = degrees.get_mut(next).unwrap();
            *count -= 1;
            if *count == 0 {
                stack.push(next);
            }
        }
    }
    if visited != degrees.len() {
        return Err("Có vòng lặp phụ thuộc".into());
    }
    Ok(())
}

pub struct Database {
    conn: Mutex<Connection>,
    db_path: PathBuf,
    backups_dir: PathBuf,
}

impl Database {
    pub fn open(app_data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(app_data_dir)
            .map_err(|e| format!("Failed to create AppData directory: {e}"))?;
        let backups_dir = app_data_dir.join("backups");
        fs::create_dir_all(&backups_dir)
            .map_err(|e| format!("Failed to create backups directory: {e}"))?;

        let db_path = app_data_dir.join("elnope_flow.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Failed to open SQLite database: {e}"))?;

        Self::configure_and_migrate(&conn, &backups_dir)?;

        Ok(Self {
            conn: Mutex::new(conn),
            db_path,
            backups_dir,
        })
    }

    fn configure_and_migrate(conn: &Connection, backups_dir: &Path) -> Result<(), String> {
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| format!("Failed to configure SQLite pragmas: {e}"))?;

        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            );",
        )
        .map_err(|e| format!("Failed to init schema_migrations: {e}"))?;

        let current_version: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to read schema version: {e}"))?;

        if current_version < 1 {
            let now = Utc::now().to_rfc3339();
            conn.execute_batch(MIGRATION_V1)
                .map_err(|e| format!("Migration v1 failed: {e}"))?;
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
                params![now],
            )
            .map_err(|e| format!("Failed to record migration v1: {e}"))?;
        }

        if current_version < 2 {
            if current_version > 0 {
                let path = backups_dir.join(format!(
                    "before-v2-{}.sqlite3",
                    Utc::now().timestamp_micros()
                ));
                conn.execute("VACUUM INTO ?1", params![path.to_string_lossy()])
                    .map_err(|e| format!("Không thể sao lưu trước khi nâng cấp: {e}"))?;
            }
            let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
            tx.execute_batch(MIGRATION_V2).map_err(|e| e.to_string())?;
            tx.execute(
                UPGRADE_SEED_RULES,
                params![include_str!(
                    "../../src/features/import-export/data/seed-ai-math-roadmap.json"
                )],
            )
            .map_err(|e| e.to_string())?;
            {
                let mut stmt = tx
                    .prepare("SELECT id FROM projects")
                    .map_err(|e| e.to_string())?;
                let ids = stmt
                    .query_map([], |r| r.get::<_, String>(0))
                    .map_err(|e| e.to_string())?;
                for id in ids {
                    validate_bundle(&Self::read_project_bundle_with_conn(
                        &tx,
                        &id.map_err(|e| e.to_string())?,
                    )?)?;
                }
                if tx
                    .prepare("PRAGMA foreign_key_check")
                    .map_err(|e| e.to_string())?
                    .exists([])
                    .map_err(|e| e.to_string())?
                {
                    return Err("Dữ liệu tham chiếu không hợp lệ".into());
                }
            }
            tx.execute(
                "INSERT INTO schema_migrations VALUES(2,?1)",
                params![Utc::now().to_rfc3339()],
            )
            .map_err(|e| e.to_string())?;
            tx.commit().map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn db_path_string(&self) -> String {
        self.db_path.to_string_lossy().into_owned()
    }

    pub fn checkpoint_and_flush(&self) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| format!("WAL checkpoint failed: {e}"))?;
        Ok(())
    }

    pub fn get_bootstrap_state(&self) -> Result<BootstrapState, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;

        let seed_val: Option<String> = conn
            .query_row(
                "SELECT value FROM workspace_meta WHERE key = 'initial_seed_completed'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed reading seed flag: {e}"))?;

        let active_project_id: Option<String> = conn
            .query_row(
                "SELECT value FROM workspace_meta WHERE key = 'active_project_id'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed reading active project id: {e}"))?;

        let settings_json: Option<String> = conn
            .query_row(
                "SELECT json_payload FROM app_settings WHERE id = 1",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed reading app settings: {e}"))?;

        let projects = Self::query_project_summaries(&conn)?;

        Ok(BootstrapState {
            initial_seed_completed: seed_val.as_deref() == Some("true"),
            active_project_id,
            settings_json,
            projects,
            db_path: self.db_path_string(),
        })
    }

    pub fn set_workspace_meta(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        conn.execute(
            "INSERT INTO workspace_meta (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|e| format!("Failed writing workspace_meta: {e}"))?;
        Ok(())
    }

    pub fn save_settings(&self, json_payload: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO app_settings (id, json_payload, updated_at) VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET json_payload = excluded.json_payload, updated_at = excluded.updated_at",
            params![json_payload, now],
        )
        .map_err(|e| format!("Failed saving app_settings: {e}"))?;
        Ok(())
    }

    pub fn list_projects(&self) -> Result<Vec<ProjectSummary>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        Self::query_project_summaries(&conn)
    }

    fn query_project_summaries(conn: &Connection) -> Result<Vec<ProjectSummary>, String> {
        let mut stmt = conn
            .prepare(
                "SELECT
                    p.id, p.name, p.description, p.icon, p.color,
                    p.is_favorite, p.is_archived, p.is_template, p.dependency_mode,
                    p.priorities_json, p.viewport_x, p.viewport_y, p.viewport_zoom,
                    p.settings_json, p.created_at, p.updated_at, p.last_opened_at,
                    (SELECT COUNT(*) FROM nodes n WHERE n.project_id = p.id) AS node_count,
                    (SELECT COUNT(*) FROM subtasks s WHERE s.project_id = p.id) AS total_subtasks,
                    (SELECT COUNT(*) FROM subtasks s WHERE s.project_id = p.id AND s.completed = 1) AS completed_subtasks,
                    (SELECT COUNT(*) FROM nodes n WHERE n.project_id = p.id
                        AND n.manual_completed = 1
                        AND NOT EXISTS (SELECT 1 FROM subtasks s2 WHERE s2.node_id = n.id)
                    ) AS completed_manual_nodes
                 FROM projects p
                 ORDER BY p.is_favorite DESC, p.last_opened_at DESC",
            )
            .map_err(|e| format!("Failed preparing project summaries query: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                let priorities_raw: String = row.get(9)?;
                let settings_raw: String = row.get(13)?;
                let priorities: Vec<PriorityDefinition> =
                    serde_json::from_str(&priorities_raw).unwrap_or_default();
                let settings: serde_json::Value =
                    serde_json::from_str(&settings_raw).unwrap_or(serde_json::json!({}));

                let project = ProjectRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    icon: row.get(3)?,
                    color: row.get(4)?,
                    is_favorite: row.get::<_, i64>(5)? != 0,
                    is_archived: row.get::<_, i64>(6)? != 0,
                    is_template: row.get::<_, i64>(7)? != 0,
                    dependency_mode: row.get(8)?,
                    priorities,
                    viewport: CanvasViewport {
                        x: row.get(10)?,
                        y: row.get(11)?,
                        zoom: row.get(12)?,
                    },
                    settings,
                    created_at: row.get(14)?,
                    updated_at: row.get(15)?,
                    last_opened_at: row.get(16)?,
                };

                Ok(ProjectSummary {
                    project,
                    node_count: row.get(17)?,
                    total_subtasks: row.get(18)?,
                    completed_subtasks: row.get(19)?,
                    completed_manual_nodes: row.get(20)?,
                })
            })
            .map_err(|e| format!("Failed querying project summaries: {e}"))?;

        let mut list = Vec::new();
        for item in rows {
            list.push(item.map_err(|e| format!("Row decode error: {e}"))?);
        }
        Ok(list)
    }

    pub fn load_project_bundle(
        &self,
        project_id: &str,
        mark_opened: bool,
    ) -> Result<ProjectBundle, String> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;

        if mark_opened {
            let now = Utc::now().to_rfc3339();
            let tx = conn
                .transaction()
                .map_err(|e| format!("Failed opening transaction: {e}"))?;
            tx.execute(
                "UPDATE projects SET last_opened_at = ?1 WHERE id = ?2",
                params![now, project_id],
            )
            .map_err(|e| format!("Failed updating last_opened_at: {e}"))?;
            tx.execute(
                "INSERT INTO workspace_meta (key, value) VALUES ('active_project_id', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![project_id],
            )
            .map_err(|e| format!("Failed updating active_project_id: {e}"))?;
            tx.commit()
                .map_err(|e| format!("Failed committing open marker: {e}"))?;
        }

        Self::read_project_bundle_with_conn(&conn, project_id)
    }

    fn read_project_bundle_with_conn(
        conn: &Connection,
        project_id: &str,
    ) -> Result<ProjectBundle, String> {
        let project = conn
            .query_row(
                "SELECT
                    id, name, description, icon, color,
                    is_favorite, is_archived, is_template, dependency_mode,
                    priorities_json, viewport_x, viewport_y, viewport_zoom,
                    settings_json, created_at, updated_at, last_opened_at
                 FROM projects WHERE id = ?1",
                params![project_id],
                |row| {
                    let priorities_raw: String = row.get(9)?;
                    let settings_raw: String = row.get(13)?;
                    let priorities: Vec<PriorityDefinition> =
                        serde_json::from_str(&priorities_raw).unwrap_or_default();
                    let settings: serde_json::Value =
                        serde_json::from_str(&settings_raw).unwrap_or(serde_json::json!({}));

                    Ok(ProjectRecord {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        description: row.get(2)?,
                        icon: row.get(3)?,
                        color: row.get(4)?,
                        is_favorite: row.get::<_, i64>(5)? != 0,
                        is_archived: row.get::<_, i64>(6)? != 0,
                        is_template: row.get::<_, i64>(7)? != 0,
                        dependency_mode: row.get(8)?,
                        priorities,
                        viewport: CanvasViewport {
                            x: row.get(10)?,
                            y: row.get(11)?,
                            zoom: row.get(12)?,
                        },
                        settings,
                        created_at: row.get(14)?,
                        updated_at: row.get(15)?,
                        last_opened_at: row.get(16)?,
                    })
                },
            )
            .map_err(|e| format!("Project '{project_id}' not found: {e}"))?;

        let mut node_stmt = conn
            .prepare(
                "SELECT
                    id, project_id, title, description, icon, color, status,
                    manual_completed, position_x, position_y, references_text,
                    references_json, notes, deadline, sort_order, created_at, updated_at
                 FROM nodes WHERE project_id = ?1 ORDER BY sort_order ASC, created_at ASC",
            )
            .map_err(|e| format!("Failed preparing nodes query: {e}"))?;

        let node_rows = node_stmt
            .query_map(params![project_id], |row| {
                let refs_raw: String = row.get(11)?;
                let references: Vec<NodeReferenceLink> =
                    serde_json::from_str(&refs_raw).unwrap_or_default();
                Ok(RoadmapNodeRecord {
                    id: row.get(0)?,
                    project_id: row.get(1)?,
                    title: row.get(2)?,
                    description: row.get(3)?,
                    icon: row.get(4)?,
                    color: row.get(5)?,
                    status: row.get(6)?,
                    manual_completed: row.get::<_, i64>(7)? != 0,
                    position: Position2D {
                        x: row.get(8)?,
                        y: row.get(9)?,
                    },
                    references_text: row.get(10)?,
                    references,
                    notes: row.get(12)?,
                    deadline: row.get(13)?,
                    sort_order: row.get(14)?,
                    created_at: row.get(15)?,
                    updated_at: row.get(16)?,
                })
            })
            .map_err(|e| format!("Failed querying nodes: {e}"))?;

        let mut nodes = Vec::new();
        for item in node_rows {
            nodes.push(item.map_err(|e| format!("Node decode error: {e}"))?);
        }

        let mut sub_stmt = conn
            .prepare(
                "SELECT
                    id, project_id, node_id, title, description, completed, status,
                    priority, notes, reference_url, deadline, estimated_minutes,
                    sort_order, completed_at, created_at, updated_at, required
                 FROM subtasks WHERE project_id = ?1 ORDER BY sort_order ASC, created_at ASC",
            )
            .map_err(|e| format!("Failed preparing subtasks query: {e}"))?;

        let sub_rows = sub_stmt
            .query_map(params![project_id], |row| {
                Ok(SubtaskRecord {
                    required: row.get(16)?,
                    id: row.get(0)?,
                    project_id: row.get(1)?,
                    node_id: row.get(2)?,
                    title: row.get(3)?,
                    description: row.get(4)?,
                    completed: row.get::<_, i64>(5)? != 0,
                    status: row.get(6)?,
                    priority: row.get(7)?,
                    notes: row.get(8)?,
                    reference_url: row.get(9)?,
                    deadline: row.get(10)?,
                    estimated_minutes: row.get(11)?,
                    sort_order: row.get(12)?,
                    completed_at: row.get(13)?,
                    created_at: row.get(14)?,
                    updated_at: row.get(15)?,
                })
            })
            .map_err(|e| format!("Failed querying subtasks: {e}"))?;

        let mut subtasks = Vec::new();
        for item in sub_rows {
            subtasks.push(item.map_err(|e| format!("Subtask decode error: {e}"))?);
        }

        let mut edge_stmt = conn
            .prepare(
                "SELECT id, project_id, source_node_id, target_node_id, label, created_at,source_handle,target_handle,dependency_type,requirement,threshold
                 FROM edges WHERE project_id = ?1 ORDER BY created_at ASC",
            )
            .map_err(|e| format!("Failed preparing edges query: {e}"))?;

        let edge_rows = edge_stmt
            .query_map(params![project_id], |row| {
                Ok(DependencyEdgeRecord {
                    source_handle: row.get(6)?,
                    target_handle: row.get(7)?,
                    dependency_type: row.get(8)?,
                    requirement: row.get(9)?,
                    threshold: row.get(10)?,
                    id: row.get(0)?,
                    project_id: row.get(1)?,
                    source_node_id: row.get(2)?,
                    target_node_id: row.get(3)?,
                    label: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|e| format!("Failed querying edges: {e}"))?;

        let mut edges = Vec::new();
        for item in edge_rows {
            edges.push(item.map_err(|e| format!("Edge decode error: {e}"))?);
        }

        Ok(ProjectBundle {
            project,
            nodes,
            subtasks,
            edges,
        })
    }

    pub fn save_project_bundle(&self, bundle: &ProjectBundle) -> Result<(), String> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed starting save transaction: {e}"))?;

        Self::write_project_bundle_in_tx(&tx, bundle)?;

        tx.commit()
            .map_err(|e| format!("Failed committing project bundle transaction: {e}"))?;
        Ok(())
    }

    fn write_project_bundle_in_tx(
        tx: &rusqlite::Transaction<'_>,
        bundle: &ProjectBundle,
    ) -> Result<(), String> {
        validate_bundle(bundle)?;
        let p = &bundle.project;
        let priorities_json = serde_json::to_string(&p.priorities)
            .map_err(|e| format!("Failed serializing priorities: {e}"))?;
        let settings_json = serde_json::to_string(&p.settings)
            .map_err(|e| format!("Failed serializing project settings: {e}"))?;

        tx.execute(
            "INSERT INTO projects (
                id, name, description, icon, color,
                is_favorite, is_archived, is_template, dependency_mode,
                priorities_json, viewport_x, viewport_y, viewport_zoom,
                settings_json, created_at, updated_at, last_opened_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                description = excluded.description,
                icon = excluded.icon,
                color = excluded.color,
                is_favorite = excluded.is_favorite,
                is_archived = excluded.is_archived,
                is_template = excluded.is_template,
                dependency_mode = excluded.dependency_mode,
                priorities_json = excluded.priorities_json,
                viewport_x = excluded.viewport_x,
                viewport_y = excluded.viewport_y,
                viewport_zoom = excluded.viewport_zoom,
                settings_json = excluded.settings_json,
                updated_at = excluded.updated_at,
                last_opened_at = excluded.last_opened_at",
            params![
                p.id,
                p.name,
                p.description,
                p.icon,
                p.color,
                i64::from(p.is_favorite),
                i64::from(p.is_archived),
                i64::from(p.is_template),
                p.dependency_mode,
                priorities_json,
                p.viewport.x,
                p.viewport.y,
                p.viewport.zoom,
                settings_json,
                p.created_at,
                p.updated_at,
                p.last_opened_at,
            ],
        )
        .map_err(|e| format!("Failed upserting project: {e}"))?;

        // Replace children cleanly within the atomic transaction to preserve referential integrity
        tx.execute("DELETE FROM edges WHERE project_id = ?1", params![p.id])
            .map_err(|e| format!("Failed clearing project edges: {e}"))?;
        tx.execute("DELETE FROM subtasks WHERE project_id = ?1", params![p.id])
            .map_err(|e| format!("Failed clearing project subtasks: {e}"))?;
        tx.execute("DELETE FROM nodes WHERE project_id = ?1", params![p.id])
            .map_err(|e| format!("Failed clearing project nodes: {e}"))?;

        {
            let mut node_stmt = tx
                .prepare(
                    "INSERT INTO nodes (
                        id, project_id, title, description, icon, color, status,
                        manual_completed, position_x, position_y, references_text,
                        references_json, notes, deadline, sort_order, created_at, updated_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                )
                .map_err(|e| format!("Failed preparing node insert: {e}"))?;

            for n in &bundle.nodes {
                let refs_json = serde_json::to_string(&n.references)
                    .map_err(|e| format!("Failed serializing node references: {e}"))?;
                node_stmt
                    .execute(params![
                        n.id,
                        p.id,
                        n.title,
                        n.description,
                        n.icon,
                        n.color,
                        n.status,
                        i64::from(n.manual_completed),
                        n.position.x,
                        n.position.y,
                        n.references_text,
                        refs_json,
                        n.notes,
                        n.deadline,
                        n.sort_order,
                        n.created_at,
                        n.updated_at,
                    ])
                    .map_err(|e| format!("Failed inserting node '{}': {e}", n.id))?;
            }
        }

        {
            let mut sub_stmt = tx
                .prepare(
                    "INSERT INTO subtasks (
                        id, project_id, node_id, title, description, completed, status,
                        priority, notes, reference_url, deadline, estimated_minutes,
                        sort_order, completed_at, created_at, updated_at, required
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                )
                .map_err(|e| format!("Failed preparing subtask insert: {e}"))?;

            for s in &bundle.subtasks {
                sub_stmt
                    .execute(params![
                        s.id,
                        p.id,
                        s.node_id,
                        s.title,
                        s.description,
                        i64::from(s.completed),
                        s.status,
                        s.priority,
                        s.notes,
                        s.reference_url,
                        s.deadline,
                        s.estimated_minutes,
                        s.sort_order,
                        s.completed_at,
                        s.created_at,
                        s.updated_at,
                        s.required,
                    ])
                    .map_err(|e| format!("Failed inserting subtask '{}': {e}", s.id))?;
            }
        }

        {
            let mut edge_stmt = tx
                .prepare(
                    "INSERT INTO edges (id, project_id, source_node_id, target_node_id, label, created_at,source_handle,target_handle,dependency_type,requirement,threshold)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6,?7,?8,?9,?10,?11)",
                )
                .map_err(|e| format!("Failed preparing edge insert: {e}"))?;

            for edge in &bundle.edges {
                edge_stmt
                    .execute(params![
                        edge.id,
                        p.id,
                        edge.source_node_id,
                        edge.target_node_id,
                        edge.label,
                        edge.created_at,
                        edge.source_handle,
                        edge.target_handle,
                        edge.dependency_type,
                        edge.requirement,
                        edge.threshold,
                    ])
                    .map_err(|e| format!("Failed inserting edge '{}': {e}", edge.id))?;
            }
        }

        Ok(())
    }

    pub fn update_project_meta(&self, project: &ProjectRecord) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        let priorities_json = serde_json::to_string(&project.priorities)
            .map_err(|e| format!("Failed serializing priorities: {e}"))?;
        let settings_json = serde_json::to_string(&project.settings)
            .map_err(|e| format!("Failed serializing settings: {e}"))?;

        conn.execute(
            "UPDATE projects SET
                name = ?2,
                description = ?3,
                icon = ?4,
                color = ?5,
                is_favorite = ?6,
                is_archived = ?7,
                is_template = ?8,
                dependency_mode = ?9,
                priorities_json = ?10,
                viewport_x = ?11,
                viewport_y = ?12,
                viewport_zoom = ?13,
                settings_json = ?14,
                updated_at = ?15,
                last_opened_at = ?16
             WHERE id = ?1",
            params![
                project.id,
                project.name,
                project.description,
                project.icon,
                project.color,
                i64::from(project.is_favorite),
                i64::from(project.is_archived),
                i64::from(project.is_template),
                project.dependency_mode,
                priorities_json,
                project.viewport.x,
                project.viewport.y,
                project.viewport.zoom,
                settings_json,
                project.updated_at,
                project.last_opened_at,
            ],
        )
        .map_err(|e| format!("Failed updating project metadata: {e}"))?;

        Ok(())
    }

    pub fn delete_project(&self, project_id: &str) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        conn.execute("DELETE FROM projects WHERE id = ?1", params![project_id])
            .map_err(|e| format!("Failed deleting project: {e}"))?;
        Ok(())
    }

    pub fn export_all_bundles(&self) -> Result<Vec<ProjectBundle>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        let summaries = Self::query_project_summaries(&conn)?;
        let mut bundles = Vec::with_capacity(summaries.len());
        for summary in summaries {
            bundles.push(Self::read_project_bundle_with_conn(
                &conn,
                &summary.project.id,
            )?);
        }
        Ok(bundles)
    }

    pub fn restore_workspace(&self, payload: &WorkspaceRestorePayload) -> Result<(), String> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|_| "Database mutex poisoned".to_string())?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed starting restore transaction: {e}"))?;

        tx.execute("DELETE FROM projects", [])
            .map_err(|e| format!("Failed clearing projects during restore: {e}"))?;

        for bundle in &payload.projects {
            Self::write_project_bundle_in_tx(&tx, bundle)?;
        }

        let now = Utc::now().to_rfc3339();
        tx.execute(
            "INSERT INTO app_settings (id, json_payload, updated_at) VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET json_payload = excluded.json_payload, updated_at = excluded.updated_at",
            params![payload.settings_json, now],
        )
        .map_err(|e| format!("Failed restoring settings: {e}"))?;

        tx.execute(
            "INSERT INTO workspace_meta (key, value) VALUES ('initial_seed_completed', 'true')
             ON CONFLICT(key) DO UPDATE SET value = 'true'",
            [],
        )
        .map_err(|e| format!("Failed restoring seed flag: {e}"))?;

        if let Some(active_id) = &payload.active_project_id {
            tx.execute(
                "INSERT INTO workspace_meta (key, value) VALUES ('active_project_id', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![active_id],
            )
            .map_err(|e| format!("Failed restoring active_project_id: {e}"))?;
        }

        tx.commit()
            .map_err(|e| format!("Failed committing workspace restore: {e}"))?;
        Ok(())
    }

    pub fn create_backup_snapshot(
        &self,
        label: &str,
        backup_json: &str,
    ) -> Result<BackupSnapshotMeta, String> {
        let parsed: serde_json::Value = serde_json::from_str(backup_json)
            .map_err(|e| format!("Invalid backup JSON payload: {e}"))?;

        let projects_arr = parsed
            .get("projects")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let project_count = projects_arr.len();
        let mut node_count = 0usize;
        let mut subtask_count = 0usize;
        for proj in &projects_arr {
            node_count += proj
                .get("nodes")
                .and_then(|v| v.as_array())
                .map(|a| a.len())
                .unwrap_or(0);
            subtask_count += proj
                .get("subtasks")
                .and_then(|v| v.as_array())
                .map(|a| a.len())
                .unwrap_or(0);
        }

        let now = Utc::now();
        let id = format!("bk-{}", now.format("%Y%m%d-%H%M%S-%3f"));
        let json_path = self.backups_dir.join(format!("{id}.json"));
        let meta_path = self.backups_dir.join(format!("{id}.meta.json"));
        let sqlite_backup_path = self.backups_dir.join(format!("{id}.sqlite3"));

        fs::write(&json_path, backup_json.as_bytes())
            .map_err(|e| format!("Failed writing backup snapshot: {e}"))?;

        // Also create a native SQLite database backup via VACUUM INTO
        if let Ok(conn) = self.conn.lock() {
            let escaped = sqlite_backup_path.to_string_lossy().replace('\'', "''");
            let _ = conn.execute_batch(&format!("VACUUM INTO '{escaped}';"));
        }

        let size_bytes = fs::metadata(&json_path).map(|m| m.len()).unwrap_or(0);
        let meta = BackupSnapshotMeta {
            id: id.clone(),
            label: if label.trim().is_empty() {
                format!("Bản sao lưu {}", now.format("%Y-%m-%d %H:%M"))
            } else {
                label.trim().to_string()
            },
            created_at: now.to_rfc3339(),
            project_count,
            node_count,
            subtask_count,
            size_bytes,
            file_path: Some(json_path.to_string_lossy().into_owned()),
        };

        let meta_bytes =
            serde_json::to_vec_pretty(&meta).map_err(|e| format!("Meta encode error: {e}"))?;
        fs::write(&meta_path, meta_bytes)
            .map_err(|e| format!("Failed writing backup metadata: {e}"))?;

        Ok(meta)
    }

    pub fn list_backups(&self) -> Result<Vec<BackupSnapshotMeta>, String> {
        let mut items = Vec::new();
        let entries = fs::read_dir(&self.backups_dir)
            .map_err(|e| format!("Failed reading backups directory: {e}"))?;

        for entry in entries.flatten() {
            let path = entry.path();
            let file_name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default();
            if file_name.ends_with(".meta.json") {
                if let Ok(bytes) = fs::read(&path) {
                    if let Ok(meta) = serde_json::from_slice::<BackupSnapshotMeta>(&bytes) {
                        items.push(meta);
                    }
                }
            }
        }
        items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        Ok(items)
    }

    pub fn load_backup_json(&self, backup_id: &str) -> Result<String, String> {
        let safe_id: String = backup_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        let json_path = self.backups_dir.join(format!("{safe_id}.json"));
        fs::read_to_string(&json_path)
            .map_err(|e| format!("Failed loading backup '{safe_id}': {e}"))
    }

    pub fn delete_backup(&self, backup_id: &str) -> Result<(), String> {
        let safe_id: String = backup_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        let _ = fs::remove_file(self.backups_dir.join(format!("{safe_id}.json")));
        let _ = fs::remove_file(self.backups_dir.join(format!("{safe_id}.meta.json")));
        let _ = fs::remove_file(self.backups_dir.join(format!("{safe_id}.sqlite3")));
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    fn temp_db_dir(suffix: &str) -> PathBuf {
        let dir = env::temp_dir().join(format!(
            "elnope_flow_test_{}_{}",
            suffix,
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn sample_bundle(project_id: &str) -> ProjectBundle {
        let now = "2026-12-16T00:00:00Z".to_string();
        ProjectBundle {
            project: ProjectRecord {
                id: project_id.to_string(),
                name: "Test Project".to_string(),
                description: "SQLite integration test".to_string(),
                icon: "Network".to_string(),
                color: "purple".to_string(),
                is_favorite: true,
                is_archived: false,
                is_template: false,
                dependency_mode: "soft".to_string(),
                priorities: vec![PriorityDefinition {
                    code: "S".to_string(),
                    label: "S-tier".to_string(),
                    description: "Mandatory".to_string(),
                    color_token: "tier-s".to_string(),
                    order: 0,
                }],
                viewport: CanvasViewport {
                    x: 10.0,
                    y: 20.0,
                    zoom: 1.0,
                },
                settings: serde_json::json!({}),
                created_at: now.clone(),
                updated_at: now.clone(),
                last_opened_at: now.clone(),
            },
            nodes: vec![
                RoadmapNodeRecord {
                    id: format!("{project_id}_n1"),
                    project_id: project_id.to_string(),
                    title: "Node 1".to_string(),
                    description: "".to_string(),
                    icon: "BookOpen".to_string(),
                    color: "blue".to_string(),
                    status: "in_progress".to_string(),
                    manual_completed: false,
                    position: Position2D { x: 0.0, y: 0.0 },
                    references_text: "Ref 1".to_string(),
                    references: vec![],
                    notes: "Note 1".to_string(),
                    deadline: None,
                    sort_order: 0,
                    created_at: now.clone(),
                    updated_at: now.clone(),
                },
                RoadmapNodeRecord {
                    id: format!("{project_id}_n2"),
                    project_id: project_id.to_string(),
                    title: "Node 2".to_string(),
                    description: "".to_string(),
                    icon: "Cpu".to_string(),
                    color: "pink".to_string(),
                    status: "not_started".to_string(),
                    manual_completed: false,
                    position: Position2D { x: 0.0, y: 200.0 },
                    references_text: "".to_string(),
                    references: vec![],
                    notes: "".to_string(),
                    deadline: None,
                    sort_order: 1,
                    created_at: now.clone(),
                    updated_at: now.clone(),
                },
            ],
            subtasks: vec![
                SubtaskRecord {
                    required: false,
                    id: format!("{project_id}_s1"),
                    project_id: project_id.to_string(),
                    node_id: format!("{project_id}_n1"),
                    title: "Task 1".to_string(),
                    description: "".to_string(),
                    completed: true,
                    status: "done".to_string(),
                    priority: "S".to_string(),
                    notes: "".to_string(),
                    reference_url: "".to_string(),
                    deadline: None,
                    estimated_minutes: Some(30),
                    sort_order: 0,
                    completed_at: Some(now.clone()),
                    created_at: now.clone(),
                    updated_at: now.clone(),
                },
                SubtaskRecord {
                    required: false,
                    id: format!("{project_id}_s2"),
                    project_id: project_id.to_string(),
                    node_id: format!("{project_id}_n1"),
                    title: "Task 2".to_string(),
                    description: "".to_string(),
                    completed: false,
                    status: "todo".to_string(),
                    priority: "S".to_string(),
                    notes: "".to_string(),
                    reference_url: "".to_string(),
                    deadline: None,
                    estimated_minutes: None,
                    sort_order: 1,
                    completed_at: None,
                    created_at: now.clone(),
                    updated_at: now.clone(),
                },
            ],
            edges: vec![DependencyEdgeRecord {
                source_handle: format!("out:{project_id}_e1"),
                target_handle: format!("in:{project_id}_e1"),
                dependency_type: None,
                requirement: "all".into(),
                threshold: None,
                id: format!("{project_id}_e1"),
                project_id: project_id.to_string(),
                source_node_id: format!("{project_id}_n1"),
                target_node_id: format!("{project_id}_n2"),
                label: "".to_string(),
                created_at: now,
            }],
        }
    }

    #[test]
    fn many_plans_remain_isolated_after_reopen_and_delete() {
        let dir = temp_db_dir("plans");
        let db = Database::open(&dir).unwrap();
        for i in 0..50 {
            let id = format!("plan_{i}");
            let mut bundle = sample_bundle(&id);
            bundle.nodes[0].notes = id.clone();
            bundle.project.viewport.x = i as f64;
            db.save_project_bundle(&bundle).unwrap();
        }
        let mut changed = db.load_project_bundle("plan_17", true).unwrap();
        changed.subtasks[1].completed = true;
        changed.subtasks[1].status = "done".into();
        changed.edges.clear();
        db.save_project_bundle(&changed).unwrap();
        db.delete_project("plan_16").unwrap();
        drop(db);

        let db = Database::open(&dir).unwrap();
        let boot = db.get_bootstrap_state().unwrap();
        assert_eq!(boot.active_project_id.as_deref(), Some("plan_17"));
        assert_eq!(db.list_projects().unwrap().len(), 49);
        assert!(db.load_project_bundle("plan_16", false).is_err());
        for i in (0..50).rev().filter(|i| *i != 16) {
            let id = format!("plan_{i}");
            let plan = db.load_project_bundle(&id, false).unwrap();
            assert_eq!(plan.project.viewport.x, i as f64);
            assert_eq!(plan.nodes.len(), 2);
            assert!(plan.nodes.iter().any(|n| n.notes == id));
            assert!(plan.nodes.iter().all(|n| n.project_id == id));
            assert_eq!(plan.subtasks.len(), 2);
            assert!(plan.subtasks.iter().all(|t| t.project_id == id));
            let done = plan.subtasks.iter().filter(|t| t.completed).count();
            assert_eq!(done, if i == 17 { 2 } else { 1 });
            assert_eq!(plan.edges.len(), if i == 17 { 0 } else { 1 });
            assert!(plan.edges.iter().all(|e| e.project_id == id));
        }
        drop(db);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn migrate_v1_backup_preserves_graph_and_reopens() {
        let dir = temp_db_dir("legacy");
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("elnope_flow.db");
        let conn = Connection::open(&file).unwrap();
        conn.execute_batch(MIGRATION_V1).unwrap();
        conn.execute_batch("INSERT INTO schema_migrations VALUES(1,'v1');
            INSERT INTO projects(id,name,priorities_json,created_at,updated_at,last_opened_at) VALUES('p','AI Mathematics — S & A Tier Roadmap','[]','v1','v1','v1');
            INSERT INTO workspace_meta VALUES('initial_seed_completed','true');").unwrap();
        let seed = include_str!("../../src/features/import-export/data/seed-ai-math-roadmap.json");
        conn.execute("INSERT INTO nodes(id,project_id,title,notes,position_x,created_at,updated_at)
            SELECT json_extract(value,'$.id'),'p',json_extract(value,'$.title'),'ghi chú',110,'v1','v1' FROM json_each(?1,'$.nodes')",params![seed]).unwrap();
        conn.execute("INSERT INTO subtasks(id,project_id,node_id,title,completed,priority,created_at,updated_at)
            SELECT n.key||'-'||t.key,'p',json_extract(n.value,'$.id'),json_extract(t.value,'$.title'),n.key=0 AND t.key<13,json_extract(t.value,'$.priority'),'v1','v1'
            FROM json_each(?1,'$.nodes') n,json_each(n.value,'$.subtasks') t",params![seed]).unwrap();
        conn.execute("INSERT INTO edges(id,project_id,source_node_id,target_node_id,created_at)
            SELECT json_extract(value,'$.id'),'p',json_extract(value,'$.source'),json_extract(value,'$.target'),'v1' FROM json_each(?1,'$.edges')",params![seed]).unwrap();
        conn.execute_batch("INSERT INTO edges VALUES('custom','p','03','06','custom','later');")
            .unwrap();
        drop(conn);
        let db = Database::open(&dir).unwrap();
        let mut p = db.load_project_bundle("p", false).unwrap();
        assert_eq!(p.nodes.len(), 9);
        assert_eq!(p.edges.len(), 13);
        assert_eq!(
            p.edges.iter().filter(|e| e.requirement == "s-tier").count(),
            12
        );
        let custom = p.edges.iter_mut().find(|e| e.id == "custom").unwrap();
        assert_eq!(custom.requirement, "all");
        custom.dependency_type = Some("hard".into());
        custom.requirement = "threshold".into();
        custom.threshold = Some(87);
        p.subtasks[0].required = true;
        db.save_project_bundle(&p).unwrap();
        drop(db);
        let db = Database::open(&dir).unwrap();
        let p = db.load_project_bundle("p", false).unwrap();
        assert_eq!(p.subtasks.len(), 135);
        assert_eq!(
            p.subtasks
                .iter()
                .filter(|s| s.node_id == "01" && s.completed)
                .count(),
            13
        );
        assert_eq!(p.subtasks.iter().filter(|s| s.required).count(), 1);
        assert_eq!(
            p.edges.iter().find(|e| e.id == "custom").unwrap().threshold,
            Some(87)
        );
        assert!(p
            .nodes
            .iter()
            .all(|n| n.notes == "ghi chú" && n.position.x == 110.));
        let files: Vec<_> = fs::read_dir(dir.join("backups")).unwrap().collect();
        assert_eq!(files.len(), 1);
        let old = Connection::open(files[0].as_ref().unwrap().path()).unwrap();
        assert_eq!(
            old.query_row("SELECT max(version) FROM schema_migrations", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert_eq!(
            old.query_row("SELECT count(*) FROM subtasks", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            135
        );
    }

    #[test]
    fn rejects_cycle_cross_project_ports_and_bad_rules() {
        let db = Database::open(&temp_db_dir("bad_graph")).unwrap();
        let good = sample_bundle("p");
        db.save_project_bundle(&good).unwrap();
        let mut bad = good.clone();
        let mut rev = bad.edges[0].clone();
        std::mem::swap(&mut rev.source_node_id, &mut rev.target_node_id);
        rev.id = "rev".into();
        rev.source_handle = "out:rev".into();
        rev.target_handle = "in:rev".into();
        bad.edges.push(rev);
        assert!(db.save_project_bundle(&bad).is_err());
        for i in 0..3 {
            let mut bad = good.clone();
            match i {
                0 => bad.nodes[0].project_id = "another".into(),
                1 => bad.edges[0].source_handle = "in:p_e1".into(),
                _ => bad.edges[0].requirement = "threshold".into(),
            }
            assert!(db.save_project_bundle(&bad).is_err());
        }
        assert_eq!(db.load_project_bundle("p", false).unwrap().edges.len(), 1);
    }

    #[test]
    fn sqlite_crud_cascade_and_summary_counts() {
        let dir = temp_db_dir("crud");
        let db = Database::open(&dir).expect("db open");

        let boot = db.get_bootstrap_state().expect("boot");
        assert!(!boot.initial_seed_completed);
        assert!(boot.projects.is_empty());

        let bundle = sample_bundle("p1");
        db.save_project_bundle(&bundle).expect("save bundle");
        db.set_workspace_meta("initial_seed_completed", "true")
            .expect("set meta");

        let summaries = db.list_projects().expect("summaries");
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].node_count, 2);
        assert_eq!(summaries[0].total_subtasks, 2);
        assert_eq!(summaries[0].completed_subtasks, 1);

        let loaded = db.load_project_bundle("p1", true).expect("load p1");
        assert_eq!(loaded.nodes.len(), 2);
        assert_eq!(loaded.subtasks.len(), 2);
        assert_eq!(loaded.edges.len(), 1);

        // Delete project -> cascades nodes, subtasks, edges, while preserving initial_seed_completed
        db.delete_project("p1").expect("delete p1");
        let boot_after = db.get_bootstrap_state().expect("boot after");
        assert!(boot_after.initial_seed_completed);
        assert!(boot_after.projects.is_empty());

        drop(db);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn transaction_rolls_back_on_self_loop_or_invalid_fk() {
        let dir = temp_db_dir("tx_rollback");
        let db = Database::open(&dir).expect("db open");

        let good = sample_bundle("p1");
        db.save_project_bundle(&good).expect("save good");

        // Attempt invalid update with self-loop edge: must roll back and keep original data intact!
        let mut bad = sample_bundle("p1");
        bad.project.name = "Corrupted Name".to_string();
        bad.edges[0].target_node_id = bad.edges[0].source_node_id.clone();

        let res = db.save_project_bundle(&bad);
        assert!(res.is_err());

        let still_good = db.load_project_bundle("p1", false).expect("still good");
        assert_eq!(still_good.project.name, "Test Project");
        assert_eq!(still_good.edges.len(), 1);
        assert_ne!(
            still_good.edges[0].source_node_id,
            still_good.edges[0].target_node_id
        );

        drop(db);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backup_and_restore_roundtrip() {
        let dir = temp_db_dir("backup");
        let db = Database::open(&dir).expect("db open");

        let p1 = sample_bundle("p1");
        db.save_project_bundle(&p1).expect("save p1");

        let snapshot_json = serde_json::json!({
            "backupVersion": "1.0",
            "projects": [p1]
        })
        .to_string();

        let meta = db
            .create_backup_snapshot("Before cleanup", &snapshot_json)
            .expect("create backup");
        assert_eq!(meta.project_count, 1);
        assert_eq!(meta.node_count, 2);
        assert_eq!(meta.subtask_count, 2);

        let listed = db.list_backups().expect("list backups");
        assert_eq!(listed.len(), 1);

        let raw = db.load_backup_json(&meta.id).expect("load backup json");
        assert!(raw.contains("Test Project"));

        db.delete_project("p1").expect("delete p1");
        assert!(db.list_projects().unwrap().is_empty());

        db.restore_workspace(&WorkspaceRestorePayload {
            settings_json: "{}".to_string(),
            active_project_id: Some("p1".to_string()),
            projects: vec![sample_bundle("p1")],
        })
        .expect("restore");

        assert_eq!(db.list_projects().unwrap().len(), 1);
        db.checkpoint_and_flush().expect("flush");

        drop(db);
        let _ = fs::remove_dir_all(&dir);
    }
}
