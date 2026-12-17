# TESTING.md — Verification & Regression Suite

> On Windows PowerShell, always use `npm.cmd` and `npx.cmd`.

## 1. Quality Gate Commands
| Check | Command | Last Verified Result |
|---|---|---|
| Lint | `npm.cmd run lint` | **PASS** (0 errors) |
| Typecheck | `npm.cmd run typecheck` | **PASS** (`tsc --noEmit` 0 errors) |
| Frontend Unit / Integration / UI / Benchmark | `npm.cmd run test` | **PASS** (31/31 tests, 6 files) |
| Rust SQLite Tests | `cargo test --manifest-path src-tauri/Cargo.toml` | **PASS** (7/7 tests) |
| Frontend Production Build | `npm.cmd run build` | **PASS** (`vite build`) |
| Windows Installer Build | `npx.cmd tauri build` | **PASS** (NSIS `.exe` built) |

## Markdown sync
Run npx.cmd vitest run src/test/markdownSync.test.ts for anchors, metadata, progress, append, DAG failures, plain Markdown, prompt sources and undo.

## Multiple plans
- uiAndBenchmark.test.tsx checks 30 distinct projects, changing plans immediately after edits, reopening workspace state, copying and deleting the copy. db.rs checks 50 plans in an isolated SQLite file, modifies one, removes another and checks all 49 survivors after reopening.
- planSafety.test.ts injects an IndexedDB rejection, checks navigation and close guards, retries, then verifies graph isolation, pinned status, folder and trash recovery. Edge UI checks exercised a failed save, retry and switch back, plus duplication, pin, folder, trash, restore and reload on disposable data.

## Windows UI checks for 1.3.0
- Verify that the sidebar outline opens a node and the pending shortcut filters only tasks for that node. Check that typing `dai so` finds `Đại số tuyến tính`. Test arrow selection in canvas search.
- At 960px wide, selecting a node should temporarily collapse the sidebar. Close the inspector and check the previous sidebar preference. Verify the dashboard opens the remaining tasks directly.
- Use a disposable workspace for tests that modify data. In Edge, check 1460×940 and 960×640 with the inspector open. The minimap must leave the zoom controls usable.
- Search with Ctrl+F and Enter. Check selection, opening details, switching filters and closing the inspector before pressing Delete. Ctrl+click should preserve multiple selected nodes.
- Add a task and undo it. Check canceling bulk edits, node deletion and backup deletion. Confirm the progress count is unchanged after cancellation.
- Try both sidebar widths and switch between the default and light themes. Verify that layout direction is an explicit choice.

## 2. Scoped Test Commands (Fast Iteration)
Run only the relevant test file while iterating:
- **Core engines / DAG / Progress / Import-Export / Store Undo-Redo:**
  `npx.cmd vitest run src/test/coreEngines.test.ts`
- **StrictMode seed & daily auto-backup regressions:**
  `npx.cmd vitest run src/test/regressions.test.ts`
- **100-node / 3000-subtask benchmark & `<App />` UI flow:**
  `npx.cmd vitest run src/test/uiAndBenchmark.test.tsx`
- **SQLite migrations, FK cascade, tx rollback, backup/restore:**
  `cargo test --manifest-path src-tauri/Cargo.toml`

- **Graph rules, routing, persistence and reduction**
  `npx.cmd vitest run src/test/dependencyGraph.test.ts`

## 3. Covered Regression Cases
- **V2 migration** checks native backup, extra custom edge, original S-tier rules, notes, 13/14 progress, 135 subtasks and reopening. Invalid project membership, port direction, thresholds and cycles reject the transaction.
- **Per-edge satisfaction** covers exact threshold boundaries, fallback rules, mixed mode, final-task guards, unchecking, prerequisites combined with AND, soft-only transitive reduction, port identity on drag, ELK bends, JSON and Markdown.
- **Dependency Validation & Circular Dependencies (`coreEngines.test.ts`):** Rejects self-loop, duplicate edge, missing node reference, and multi-hop cycle (`Node C → Node A → Node B → Node C`); allows valid diamond convergence.
- **Edge Direction & Hard-Block Availability (`coreEngines.test.ts`):** `source → target` blocks `target` completion in `hard` mode until `source` completes; unlocks when `source` completes.
- **Progress Calculation (`coreEngines.test.ts`):** Verifies `projectProgress = Σcompleted / Σtotal` (1/10 = 10%, not 50% node average), 0-subtask `manualCompleted` rule, and separation of `completionPercent` vs `compositionPercent`.
- **Import / Export (`coreEngines.test.ts`):** Rejects bad `schemaVersion`, duplicate IDs, invalid priority, missing refs; auto-layouts missing positions; lossless JSON & Markdown round-trips; SVG export.
- **Undo / Redo & Store CRUD (`coreEngines.test.ts`):** Subtask toggle undo/redo, backup & restore round-trip.
- **Seed & Auto-Backup Regressions (`coreEngines.test.ts`, `regressions.test.ts`):** Exact 9 nodes / 135 subtasks (74 S, 61 A) / 12 edges; never re-seeded after deletion; concurrent `initializeWorkspace()` seeds once; daily auto-backup retains max 7 auto snapshots and preserves manual backups.
- **SQLite Persistence (`src-tauri/src/db.rs`):** CRUD + FK cascade delete, transaction rollback on self-loop edge, backup/restore + `VACUUM INTO`.
- **Performance Benchmarks (`uiAndBenchmark.test.tsx`):**
  - 100 nodes + 3,000 subtasks: 1 checkbox tick preserves exact metric references on 99/100 unaffected nodes (`===`), zero `nodesById` churn.
  - 20 consecutive project switches: resets undo stacks cleanly with no state leak.
  - Loaded view switching `< 150ms`.

## 4. Verification Status Notes
- All automated checks above (`lint`, `typecheck`, `vitest`, `cargo test`, `tauri build`) ran and passed after the final code changes.
- Browser QA used an isolated Microsoft Edge profile and SQLite snapshot projected into IndexedDB. Each SVG path was sampled at 3-unit intervals and compared with card bounds and endpoint handles. The baseline showed three card intersections across two long edges. Both new modes, drag, undo and the two layout directions showed zero intersections in this fixture. See `release-artifacts/graph-qa/` for screenshots.
- Build side-by-side while the older release is open with `npx.cmd tauri build --target x86_64-pc-windows-msvc`. Collect artifacts under `src-tauri/target/x86_64-pc-windows-msvc/release/`.
