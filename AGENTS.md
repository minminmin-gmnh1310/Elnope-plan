# AGENTS.md — Single Entry Point for Elnope Flow

> **Read this file first.** Use **Task-Based Context Loading (§3)** below to read only the docs and files needed for your task. Never load chat history or internal IDE artifacts.

## 1. Project Overview & Tech Stack
- **Goal:** Offline-first, local-first Windows desktop visual planning & dependency graph app (`Workspace → Project → Node → Subtasks`). Subtasks are **never** rendered as separate canvas nodes.
- **Stack:** Tauri 2 (`src-tauri`, Rust `rusqlite` bundled SQLite) · React 18 + TypeScript `strict` · Vite 6 · Tailwind CSS 3 · `@xyflow/react` 12 · Zustand 5 (granular selectors) · Zod 3 · `elkjs` (Auto Layout worker) · `@dagrejs/dagre` (synchronous import fallback) · Lucide React · Vitest + React Testing Library.

## 2. Repository Map & Commands
```text
src/App.tsx                        App shell, lazy views, global shortcuts, close-flush, daily auto-backup
src/shared/types/domain.ts         Canonical domain types (sync with src-tauri/src/models.rs)
src/features/theme/                tokens.css (CSS vars), themeConfig.ts (node colors, icons, priorities)
src/features/graph/                RoadmapCanvas, RoadmapNode, DependencyEdge, NodeInspector, routingEngine, layeredEngine, layoutEngine
src/features/dependencies/         dependencyEngine.ts (DAG validation, cycle path, ready/blocked state)
src/features/progress/             progressEngine.ts, StatsView.tsx
src/features/projects/             useWorkspaceStore.ts, ProjectsView.tsx, CreateProjectModal.tsx
src/features/tasks/                TasksView.tsx (virtualized cross-node task manager)
src/features/dashboard/            DashboardView.tsx
src/features/import-export/        schema.ts (Zod v1.0), importEngine, exportEngine, promptGenerator, AiImportModal
src/features/persistence/          persistenceService, tauriSqliteAdapter, indexedDbAdapter, autoBackup
src/features/settings/             useSettingsStore.ts, SettingsView.tsx
src/features/ui/                   Sidebar, TopToolbar, CommandPalette, VirtualList, Modal, Toast, DynamicIcon
src/test/                          coreEngines.test.ts, regressions.test.ts, uiAndBenchmark.test.tsx
src-tauri/src/                     lib.rs (Tauri commands + exit flush), db.rs (SQLite + migrations), models.rs
```

> **Windows PowerShell note:** `npm.ps1` is blocked by ExecutionPolicy → always use **`npm.cmd`** and **`npx.cmd`**.

| Purpose | Command |
|---|---|
| Install deps | `npm.cmd install` |
| Dev UI (browser + IndexedDB) | `npm.cmd run dev` (http://localhost:1420) |
| Dev desktop (Tauri + SQLite) | `npx.cmd tauri dev` |
| Typecheck | `npm.cmd run typecheck` |
| Lint | `npm.cmd run lint` |
| Frontend tests (Vitest) | `npm.cmd run test` (or `npx.cmd vitest run <file>`) |
| Rust SQLite tests | `cargo test --manifest-path src-tauri/Cargo.toml` |
| Frontend build | `npm.cmd run build` |
| Windows installer build | `npx.cmd tauri build` → `src-tauri/target/release/bundle/nsis/` |

## 3. Task-Based Context Loading (Save Tokens)
Load **only** the docs matching your task:
- **UI / Styling / Component fix:** `AGENTS.md` → `DESIGN_SYSTEM.md` → target component.
- **Dependency Graph / Canvas / Edge Routing:** `AGENTS.md` → `ARCHITECTURE.md` (§ Dependency & Graph) → `TESTING.md` → `src/features/graph/` & `src/features/dependencies/`.
- **Database / Persistence / Backup:** `AGENTS.md` → `DATABASE.md` → `src-tauri/src/db.rs` & `src/features/persistence/`.
- **Continue Unfinished Work:** `AGENTS.md` → `HANDOFF.md` → `IMPLEMENTATION_STATUS.md`.
- **Import / Export / Seed:** `AGENTS.md` → `AI_IMPORT_SCHEMA.md` → `src/features/import-export/`.
- **Windows Build / Packaging:** `README.md` → `TESTING.md` → `src-tauri/tauri.conf.json`.

## 4. Critical Rules & Invariants
1. **Architecture & State:**
   - Feature-based placement under `src/features/<feature>/`. Business logic must be **pure functions** in `*Engine.ts` with unit tests.
   - All graph/subtask mutations must go through `useWorkspaceStore` (`applyGraphMutation`) for undo/redo + autosave + progress recomputation.
   - Use **narrow Zustand selectors** (`useStore(s => s.x)`). Never return newly allocated arrays/objects from selectors (causes infinite render loops).
   - Keep `React.memo` and id-scoped selectors on `RoadmapNode` and `DependencyEdge`. Never write to DB during node drag (`onNodeDragStop` only).
2. **DAG & Progress Invariants:**
   - `source → target` means `source` is a prerequisite of `target`. Reject self-loops, duplicates, missing nodes, and cycles.
   - Keep all stored edges for readiness, Inspector, undo and export. Simplification and focus affect only the canvas. Compute satisfaction from the source tasks and the individual edge rule. Never infer it from selection or target readiness.
   - Project progress = `Σ completed subtasks / Σ total subtasks` (never average node percentages). Keep actual completion separate from priority composition.
3. **UI/UX:**
   - Colors only via CSS tokens (`tokens.css` / Tailwind semantic classes); no hardcoded hex in components (except `exportEngine.ts` for standalone SVG/PNG).
   - Lucide icons only (`DynamicIcon` whitelist). All UI text in Vietnamese. No fake buttons, placeholders, or random metrics.
   - Do not redesign the UGREEN dark-purple/magenta theme unless explicitly requested.
4. **Data Safety & SQLite:**
   - **Never** edit released migrations V1/V2 in `src-tauri/src/db.rs`. Back up existing databases before V3+ and add a Rust test.
   - Sync domain changes across `src/shared/types/domain.ts` ↔ `src-tauri/src/models.rs` ↔ `db.rs` ↔ `indexedDbAdapter.ts` ↔ `schema.ts`/`exportEngine.ts`.
   - Seed project runs **only** when `workspace_meta.initial_seed_completed` is absent. Never re-seed if user deleted it.
   - No `localStorage` as DB, no network/telemetry, no `eval`. Keep `src-tauri/capabilities/default.json` minimal (`["core:default"]`).
5. **Safety & Git Hygiene:**
   - Never run `git reset --hard`, `git clean`, or auto-push. Never store secrets in docs or code.

## 5. Session Workflow & Definition of Done
For Windows desktop changes that need a runnable build, build the Windows executable and provide its path. Install the new build when the user requests installation. Always use `npm.cmd` and `npx.cmd` in PowerShell.
**On session start:** (1) Read `AGENTS.md` → (2) Check `git status` (if git repo) → (3) Read `HANDOFF.md` → (4) Read task-specific docs → (5) Inspect actual source code (source code wins if docs are stale; update docs).

**Definition of Done:** Scoped tests + `npm.cmd run typecheck` + `npm.cmd run lint` pass; run `npm.cmd run test` and `cargo test --manifest-path src-tauri/Cargo.toml` for cross-cutting/DB changes.

**Automatic Documentation Maintenance (after each task, update only affected docs):**
- `HANDOFF.md` (always update before ending a task)
- `IMPLEMENTATION_STATUS.md` (if feature status changed)
- `ARCHITECTURE.md` / `DATABASE.md` / `DESIGN_SYSTEM.md` / `AI_IMPORT_SCHEMA.md` (only if that subsystem changed)
- `CHANGELOG.md` (for notable user-facing changes)
