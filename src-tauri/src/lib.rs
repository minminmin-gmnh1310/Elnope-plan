mod exports;
pub mod db;
pub mod models;

use std::sync::Arc;
use tauri::{Manager, State, WindowEvent};

use crate::db::Database;
use crate::models::{
    BackupSnapshotMeta, BootstrapState, ProjectBundle, ProjectRecord, ProjectSummary,
    WorkspaceRestorePayload,
};

#[tauri::command]
fn db_get_bootstrap_state(db: State<'_, Arc<Database>>) -> Result<BootstrapState, String> {
    db.get_bootstrap_state()
}

#[tauri::command]
fn db_set_workspace_meta(
    db: State<'_, Arc<Database>>,
    key: String,
    value: String,
) -> Result<(), String> {
    db.set_workspace_meta(&key, &value)
}

#[tauri::command]
fn db_save_settings(db: State<'_, Arc<Database>>, json_payload: String) -> Result<(), String> {
    db.save_settings(&json_payload)
}

#[tauri::command]
fn db_list_projects(db: State<'_, Arc<Database>>) -> Result<Vec<ProjectSummary>, String> {
    db.list_projects()
}

#[tauri::command]
fn db_load_project(
    db: State<'_, Arc<Database>>,
    project_id: String,
    mark_opened: bool,
) -> Result<ProjectBundle, String> {
    db.load_project_bundle(&project_id, mark_opened)
}

#[tauri::command]
fn db_save_project_bundle(
    db: State<'_, Arc<Database>>,
    bundle: ProjectBundle,
) -> Result<(), String> {
    db.save_project_bundle(&bundle)
}

#[tauri::command]
fn db_update_project_meta(
    db: State<'_, Arc<Database>>,
    project: ProjectRecord,
) -> Result<(), String> {
    db.update_project_meta(&project)
}

#[tauri::command]
fn db_delete_project(db: State<'_, Arc<Database>>, project_id: String) -> Result<(), String> {
    db.delete_project(&project_id)
}

#[tauri::command]
fn db_export_all_bundles(db: State<'_, Arc<Database>>) -> Result<Vec<ProjectBundle>, String> {
    db.export_all_bundles()
}

#[tauri::command]
fn db_restore_workspace(
    db: State<'_, Arc<Database>>,
    payload: WorkspaceRestorePayload,
) -> Result<(), String> {
    db.restore_workspace(&payload)
}

#[tauri::command]
fn db_create_backup(
    db: State<'_, Arc<Database>>,
    label: String,
    backup_json: String,
) -> Result<BackupSnapshotMeta, String> {
    db.create_backup_snapshot(&label, &backup_json)
}

#[tauri::command]
fn db_list_backups(db: State<'_, Arc<Database>>) -> Result<Vec<BackupSnapshotMeta>, String> {
    db.list_backups()
}

#[tauri::command]
fn db_load_backup_json(db: State<'_, Arc<Database>>, backup_id: String) -> Result<String, String> {
    db.load_backup_json(&backup_id)
}

#[tauri::command]
fn db_delete_backup(db: State<'_, Arc<Database>>, backup_id: String) -> Result<(), String> {
    db.delete_backup(&backup_id)
}

#[tauri::command]
fn db_flush(db: State<'_, Arc<Database>>) -> Result<(), String> {
    db.checkpoint_and_flush()
}

#[tauri::command]
fn app_exit_cleanly(app: tauri::AppHandle, db: State<'_, Arc<Database>>) {
    let _ = db.checkpoint_and_flush();
    app.exit(0);
}

fn resolve_storage_dir(app: &tauri::App) -> Result<std::path::PathBuf, String> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            if exe_dir.join("portable.mode").exists() {
                return Ok(exe_dir.join("data"));
            }
        }
    }
    app.path()
        .app_data_dir()
        .map_err(|e| format!("Failed resolving Windows AppData directory: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let storage_dir = resolve_storage_dir(app)?;
            let database = Arc::new(Database::open(&storage_dir)?);
            app.manage(database);
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(
                event,
                WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
            ) {
                if let Some(db) = window.try_state::<Arc<Database>>() {
                    let _ = db.checkpoint_and_flush();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            db_get_bootstrap_state,
            db_set_workspace_meta,
            db_save_settings,
            db_list_projects,
            db_load_project,
            db_save_project_bundle,
            db_update_project_meta,
            db_delete_project,
            db_export_all_bundles,
            db_restore_workspace,
            db_create_backup,
            db_list_backups,
            db_load_backup_json,
            db_delete_backup,
            db_flush,
            exports::save_plan_export,
            exports::open_plan_exports,
            app_exit_cleanly,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Elnope Flow Tauri application")
        .run(|app_handle, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                if let Some(db) = app_handle.try_state::<Arc<Database>>() {
                    let _ = db.checkpoint_and_flush();
                }
            }
        });
}
