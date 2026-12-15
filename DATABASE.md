# DATABASE.md — SQLite Persistence & Data Safety

## 1. Database Location
- **Standard Windows Desktop (NSIS / `elnope-flow.exe`):**
  - DB: `%APPDATA%\com.elnope.flow\elnope_flow.db` (plus `-wal` and `-shm`)
  - Backups: `%APPDATA%\com.elnope.flow\backups\bk-*.json`, `*.meta.json`, `*.sqlite3`
- **Portable Mode:** When `portable.mode` exists next to `elnope-flow.exe` (handled in `resolve_storage_dir` in `src-tauri/src/lib.rs`), storage moves to `<exe_dir>\data\elnope_flow.db` and `<exe_dir>\data\backups\`.
- **Browser Dev / Tests:** `IndexedDbAdapter` (`src/features/persistence/indexedDbAdapter.ts`) mirrors constraints in IndexedDB (`elnope_flow_idb_v1` in browser; unique DB names per test).

## 2. Engine & Pragmas (`src-tauri/src/db.rs`)
Configured on every connection in `Database::configure_and_migrate`:
- `PRAGMA foreign_keys = ON;`
- `PRAGMA journal_mode = WAL;`
- `PRAGMA synchronous = NORMAL;`
- `PRAGMA busy_timeout = 5000;`
- Bundled SQLite via `rusqlite = { version = "0.32", features = ["bundled"] }`.

## 3. Schema (`MIGRATION_V1`)
- **`schema_migrations`**: `version INTEGER PRIMARY KEY`, `applied_at TEXT NOT NULL`
- **`workspace_meta`**: `key TEXT PRIMARY KEY`, `value TEXT NOT NULL` (stores `initial_seed_completed`, `active_project_id`)
- **`app_settings`**: `id INTEGER PRIMARY KEY CHECK (id = 1)`, `json_payload TEXT NOT NULL`, `updated_at TEXT NOT NULL`
- **`projects`**: `id TEXT PK`, `name`, `description`, `icon`, `color`, `is_favorite`, `is_archived`, `is_template`, `dependency_mode` (`'soft'`), `priorities_json`, `viewport_x/y/zoom`, `settings_json`, `created_at`, `updated_at`, `last_opened_at`
- **`nodes`**: `id TEXT PK`, `project_id TEXT FK -> projects(id) ON DELETE CASCADE`, `title`, `description`, `icon`, `color`, `status`, `manual_completed`, `position_x/y`, `references_text`, `references_json`, `notes`, `deadline`, `sort_order`, `created_at`, `updated_at`. Index: `idx_nodes_project(project_id, sort_order)`.
- **`subtasks`**: `id TEXT PK`, `project_id TEXT FK -> projects(id) ON DELETE CASCADE`, `node_id TEXT FK -> nodes(id) ON DELETE CASCADE`, `title`, `description`, `completed`, `status`, `priority`, `notes`, `reference_url`, `deadline`, `estimated_minutes`, `sort_order`, `completed_at`, `created_at`, `updated_at`. Indexes: `idx_subtasks_project(project_id)`, `idx_subtasks_node(node_id, sort_order)`.
- **`edges`**: `id TEXT PK`, `project_id TEXT FK -> projects(id) ON DELETE CASCADE`, `source_node_id TEXT FK -> nodes(id) ON DELETE CASCADE`, `target_node_id TEXT FK -> nodes(id) ON DELETE CASCADE`, `label`, `created_at`. Constraints: `UNIQUE(project_id, source_node_id, target_node_id)`, `CHECK(source_node_id <> target_node_id)`. Index: `idx_edges_project(project_id)`.

### Migration V2
- Existing v1 databases get a native `backups/before-v2-<timestamp>.sqlite3` snapshot via VACUUM INTO before the transaction. A failure to back up, validate the DAG or verify foreign keys prevents the upgrade.
- Adds `subtasks.required` and `edges.source_handle`, `target_handle`, `dependency_type`, `requirement`, `threshold`. NULL type inherits the project's soft/hard setting. Handles are derived once from edge identity. SQLite, IndexedDB and JSON restore validate the same directions and options.
- V1 defaults to all tasks. Only matching original seed pairs on a project with the original name, all nine matching titles and creation timestamps receive S-tier rules. No endpoint is rewritten. Later additions and deletions survive. Old browser data and backup JSON use `bundleEngine.ts`.
- The routing cache, simplified view, focus and hover have no database fields.

## 4. Transactions, Autosave & Flush
- **Atomic writes:** `save_project_bundle` and `restore_workspace` wrap all deletes/inserts inside `conn.transaction()? ... tx.commit()?`. Any FK or edge constraint error rolls back cleanly.
- **Debounced autosave (`src/features/projects/useWorkspaceStore.ts`):**
  - Graph/subtask edits: `160ms` debounce (`persistRunner`).
  - Viewport pan/zoom: `450ms` debounce (`viewportRunner` → `update_project_meta`).
  - Settings (`useSettingsStore.ts`): `300ms` debounce (`save_settings`).
  - **Drag rule:** `onNodeDrag` updates memory only; DB save triggers only on `onNodeDragStop`.
- Project tabs last one session. Pins use is_favorite. Folder and trash data use settings_json.folder and settings_json.trash (at, wasArchived). Trash sets is_archived and preserves the bundle until explicit permanent deletion. No migration required.
- Debounced bundle saves run sequentially. Failed writes block project changes and normal desktop close. A successful retry clears the error. The native close handler waits for the store before invoking app_exit_cleanly. Forced termination can still lose pending edits.
- **Close flush:** `App.tsx` flushes on `visibilitychange` (hidden) and `pagehide`. Rust `lib.rs` runs `db.checkpoint_and_flush()` (`PRAGMA wal_checkpoint(TRUNCATE);`) on `WindowEvent::CloseRequested`, `WindowEvent::Destroyed`, and `RunEvent::Exit`.

## 5. Backup, Restore & Recovery
- **Manual & Automatic Snapshots (`create_backup_snapshot`):** Writes `.json` (`WorkspaceBackupPayload` v1.0), `.meta.json`, and native SQLite `VACUUM INTO '<id>.sqlite3'`.
- **Daily Auto-Backup (`src/features/persistence/autoBackup.ts`):** Runs at most once per 24h after bootstrap when `settings.autoBackup === true`; keeps latest 7 `[Tự động]` snapshots; **never** prunes manual snapshots.
- **Restore (`restore_workspace`):** Validated first by `validateWorkspaceBackupJson` (Zod + full DAG check) before touching DB, then applied atomically in a single transaction.

## 6. Seed Project Behavior
- `bootstrapWorkspace()` (`src/features/persistence/persistenceService.ts`) uses a single-flight lock (`bootstrapWorkspaceSingleFlight` in `useWorkspaceStore.ts`).
- Seeds `src/features/import-export/data/seed-ai-math-roadmap.json` **only** when `initial_seed_completed` is not `'true'` and `projects.length === 0`.
- Deleting the seed project does **not** clear `initial_seed_completed`, so it is never recreated.

## 7. Data Safety Rules (Mandatory for Agents)
1. **Never** modify released V1/V2. Back up before additive V3+ + Rust test.
2. **Never** reset or mutate the user's production `%APPDATA%\com.elnope.flow\elnope_flow.db` during development or tests.
3. **Never** overwrite existing projects on import/restore without explicit user confirmation and atomic transaction.
4. Always test persistence changes using isolated temp dirs (`std::env::temp_dir()` in Rust) or unique `new IndexedDbAdapter('<unique>')` in Vitest.
