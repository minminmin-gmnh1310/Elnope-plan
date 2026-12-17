# IMPLEMENTATION_STATUS.md

- **Current Version:** `1.5.0`
- **Last Updated:** 2026-12-17
- **Overall Build Status:** Passing (`lint`, `typecheck`, `vitest`, `cargo test`, `tauri build` NSIS + Portable)

Markdown sync supports anchored renames, source attachments, selective preview, DAG validation and one-step undo. Windows exports use a dedicated Downloads folder with collision-safe filenames.

## 1. Implemented and Verified (Automated Tests + Build)
- **Core Engines & State:** DAG Dependency Engine (cycle/self-loop/duplicate/missing-node checks, Soft/Hard modes), Progress Engine (`Σcompleted / Σtotal`, 0-subtask manual rule, tier completion vs composition), ELK worker Auto-Layout (`TB`/`LR`), 50-step Undo/Redo, normalized `useWorkspaceStore`.
- **SQLite Persistence (`src-tauri/src/db.rs`):** Bundled `rusqlite`, WAL mode, foreign keys `ON DELETE CASCADE`, `MIGRATION_V1` + backed-up additive V2, atomic `save_project_bundle` & `restore_workspace`, `VACUUM INTO` + JSON backup/restore, `portable.mode` (`./data/`), daily auto-backup (`autoBackup.ts`).
- **Seed Project:** `AI Mathematics — S & A Tier Roadmap` (9 nodes, 135 subtasks: 74 S-tier, 61 A-tier, 12 soft S-tier edges, 9 visible by default), single-flight seed only on first run.
- **AI Import / Export:** Zod `schemaVersion: "1.0"`, prompt generator, structured Markdown import, JSON and structured Markdown with per-edge rules, routed SVG/PNG 2x export.
- **Views & Components:** Collapsible Sidebar, Top Toolbar, React Flow Canvas + memoized `RoadmapNode`/`DependencyEdge`, resizable `NodeInspector`, Dashboard, virtualized `TasksView`, `ProjectsView` + Templates + Custom Priorities, `StatsView`, `SettingsView`, `CommandPalette` (`Ctrl+K`).
- **Multiple plans** — session tabs, persistent pins and folders, reversible trash, failure handling on switch and normal desktop close.
- **Automated Verification:** `eslint` (0 errors), `tsc --noEmit` (0 errors), `vitest run` (31/31 tests incl. 100-node / 3,000-subtask render-isolation & 20-project-switch benchmarks), `cargo test` (7/7 Rust tests), `npx.cmd tauri build` (Windows x64 EXE).

## Desktop UI 1.3
- Sidebar outline, searchable Vietnamese text with or without accents, keyboard result navigation, a pending-task shortcut, grouped next actions and reduced visual chrome across all six screens.
- Edge checks used disposable test data, including 23/135 progress. Checked narrow window layout and large fonts, theme changes, undo, layout, pending-task filtering, navigating from the outline and dashboard, canceling destructive actions and Ctrl+F with arrow keys. Screenshots in `release-artifacts/ux13/`.

## Desktop UI 1.2
- Updated the shared palette, toolbar, navigation and inspector. The canvas adapts card detail to zoom and preserves the visible selection as the inspector resizes.
- Checked six views in Edge using disposable IndexedDB seed data. Tested search, multi-selection, undo, task editing, layout, destructive action cancellation and a narrow window. Screenshots in `release-artifacts/ux-qa/`.

## 2. Graph verification
- Checked in Microsoft Edge with an isolated copy of the SQLite data. Confirmed 9/12 views, Inspector, focus, matched ports, color changes when editing rules or unchecking S-tier, drag, undo, TB and LR layout. Screenshots in `release-artifacts/graph-qa/`.
- The renderer routes around measured cards. Directly overlapping cards can obstruct ports. No global minimum crossing guarantee.
- Compact Mode settings and native window lifecycle were outside the graph UI test scope.

## 3. Partially Implemented / Known Technical Debt
- **Multi-language UI:** `AppSettings.language` type allows `'vi' | 'en'`, but UI text is Vietnamese-only (language switcher was intentionally removed from `SettingsView` to avoid a fake control).

## 4. Planned / Out of Scope for v1.4.0
- Cloud sync / Elnope Harness integration (extension points ready in `IPersistenceAdapter` and `WorkspaceBackupPayload`).
- Automatic resolution of manually overlapping cards.

## 5. Next Recommended Tasks
1. For further routing QA, test dense custom graphs and mixed-size cards.
