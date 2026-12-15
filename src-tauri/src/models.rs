use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasViewport {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriorityDefinition {
    pub code: String,
    pub label: String,
    pub description: String,
    pub color_token: String,
    pub order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NodeReferenceLink {
    pub id: String,
    pub title: String,
    pub url: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Position2D {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRecord {
    pub id: String,
    pub name: String,
    pub description: String,
    pub icon: String,
    pub color: String,
    pub is_favorite: bool,
    pub is_archived: bool,
    pub is_template: bool,
    pub dependency_mode: String,
    pub priorities: Vec<PriorityDefinition>,
    pub viewport: CanvasViewport,
    pub settings: serde_json::Value,
    pub created_at: String,
    pub updated_at: String,
    pub last_opened_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    #[serde(flatten)]
    pub project: ProjectRecord,
    pub node_count: i64,
    pub total_subtasks: i64,
    pub completed_subtasks: i64,
    pub completed_manual_nodes: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoadmapNodeRecord {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub description: String,
    pub icon: String,
    pub color: String,
    pub status: String,
    pub manual_completed: bool,
    pub position: Position2D,
    pub references_text: String,
    pub references: Vec<NodeReferenceLink>,
    pub notes: String,
    pub deadline: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtaskRecord {
    #[serde(default)]
    pub required: bool,
    pub id: String,
    pub project_id: String,
    pub node_id: String,
    pub title: String,
    pub description: String,
    pub completed: bool,
    pub status: String,
    pub priority: String,
    pub notes: String,
    pub reference_url: String,
    pub deadline: Option<String>,
    pub estimated_minutes: Option<i64>,
    pub sort_order: i64,
    pub completed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DependencyEdgeRecord {
    pub source_handle: String,
    pub target_handle: String,
    pub dependency_type: Option<String>,
    pub requirement: String,
    pub threshold: Option<i64>,
    pub id: String,
    pub project_id: String,
    pub source_node_id: String,
    pub target_node_id: String,
    pub label: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBundle {
    pub project: ProjectRecord,
    pub nodes: Vec<RoadmapNodeRecord>,
    pub subtasks: Vec<SubtaskRecord>,
    pub edges: Vec<DependencyEdgeRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapState {
    pub initial_seed_completed: bool,
    pub active_project_id: Option<String>,
    pub settings_json: Option<String>,
    pub projects: Vec<ProjectSummary>,
    pub db_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSnapshotMeta {
    pub id: String,
    pub label: String,
    pub created_at: String,
    pub project_count: usize,
    pub node_count: usize,
    pub subtask_count: usize,
    pub size_bytes: u64,
    pub file_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRestorePayload {
    pub settings_json: String,
    pub active_project_id: Option<String>,
    pub projects: Vec<ProjectBundle>,
}
