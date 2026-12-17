# ARCHITECTURE — Elnope Flow

## 1. Tổng quan

```mermaid
flowchart LR
  subgraph WebView2["WebView2 — React 18 + TypeScript strict"]
    UI["UI features<br/>(Sidebar, Toolbar, Canvas, Inspector, Views)"]
    WS["useWorkspaceStore<br/>(Zustand — graph + progress + undo)"]
    INS["useInspectorStore / useUIStore / useSettingsStore"]
    ENG["Pure engines<br/>dependency · progress · layout · import/export"]
    PA["IPersistenceAdapter"]
  end
  subgraph Rust["Tauri 2 (Rust)"]
    CMD["#[tauri::command] db_* / app_exit_cleanly"]
    DB["db.rs — rusqlite (bundled SQLite)<br/>WAL · FK · migrations · tx · backups"]
  end
  FILE[("%APPDATA%\\com.elnope.flow\\elnope_flow.db<br/>hoặc .\\data\\ nếu có portable.mode")]
  UI --> WS --> ENG
  UI --> INS
  WS --> PA -->|invoke IPC| CMD --> DB --> FILE
  PA -.browser/tests.-> IDB[("IndexedDB adapter")]
```

- **Local-first, offline:** không server, không tài khoản, không network. CSP trong `src-tauri/tauri.conf.json` chỉ cho phép `self` + IPC.
- **Business logic thuần:** các hàm tính toán nằm trong `*Engine.ts`, test độc lập bằng Vitest, không phụ thuộc React.

## 2. Bản đồ Subsystem (Responsibility → Entry Points → Dependencies)

| Subsystem | Trách nhiệm | Files chính | Ghi chú / Bất biến |
|---|---|---|---|
| **App Shell** | Bootstrap, lazy views, phím tắt toàn cục, flush khi ẩn/đóng, auto backup | `src/App.tsx`, `src/main.tsx` | Dashboard/Tasks/Projects/Stats/Settings dùng `React.lazy`. |
| **State Management** | Normalized graph (`nodesById`, `nodeIds`, `subtasksByNodeId`, `edges`), 50-step Undo/Redo, debounced autosave | `src/features/projects/useWorkspaceStore.ts`, `src/features/graph/useInspectorStore.ts`, `src/features/ui/useUIStore.ts`, `src/features/settings/useSettingsStore.ts` | Tách graph state khỏi inspector state. Dùng selector hẹp; không trả về array/object mới trong selector. |
| **Canvas & Node/Edge UI** | Infinite canvas, pan/zoom, multi-select, copy/paste, context menu, minimap, viewport per project | `src/features/graph/RoadmapCanvas.tsx`, `RoadmapNode.tsx`, `DependencyEdge.tsx`, `NodeInspector.tsx` | `RoadmapNode` & `DependencyEdge` dùng `React.memo` + selector theo `id`. Lưu `measured` dimensions để tránh nhảy canvas/minimap trống. |
| **Dependency Engine** | Validate DAG (`source → target`), phát hiện cycle (BFS trả đường đi vòng), tính `ready`/`hardBlocked`/`softWarning` | `src/features/dependencies/dependencyEngine.ts` | `source → target` = `source` là tiên quyết của `target`. Chặn self-loop, trùng cạnh, node thiếu, cycle. |
| **Edge Routing & Colors** | Cổng riêng theo mã cạnh, đường vuông góc bo góc 10px và mũi tên cùng màu | `routingEngine.ts`, `DependencyEdge.tsx`, `RoadmapCanvas.tsx` | Dùng kích thước đo được. Khi kéo, giữ đường cũ còn hợp lệ và tìm hành lang trống cho đường bị ảnh hưởng. |
| **Progress Engine** | Tiến độ node, project, và từng priority tier trong 1 pass `O(N+S+E)` | `src/features/progress/progressEngine.ts`, `StatsView.tsx` | Project progress = `Σcompleted / Σtotal` (không trung bình %). Node 0 subtask dùng `manualCompleted`. Tách `completionPercent` vs `compositionPercent`. |
| **Auto-Layout** | ELK Layered trên Web Worker cục bộ, TB/LR | `layeredEngine.ts`, `useGraphViewStore.ts`, `layoutEngine.ts` | Dùng ports, sections và bendPoints của ELK. Kết quả cũ bị bỏ nếu graph đổi trong khi chạy. Dagre chỉ khởi tạo vị trí khi nhập thiếu tọa độ. |
| **Project / Node / Subtask** | CRUD project/node/subtask, template, custom priorities, virtualized cross-node tasks | `ProjectsView.tsx`, `CreateProjectModal.tsx`, `NodeInspector.tsx`, `TasksView.tsx`, `VirtualList.tsx` | Subtask **không bao giờ** là node trên canvas. Danh sách > 60 dòng dùng `VirtualList`. |
| **Import / Export & Seed** | Prompt generator, Zod schema v1.0, Markdown import, lossless JSON/MD/SVG/PNG export, seed 135 tasks | `src/features/import-export/*` | Import tạo project mới trong 1 transaction, tự auto-layout nếu thiếu `position`. |
| **SQLite & Persistence** | Dual adapter (`TauriSqliteAdapter` / `IndexedDbAdapter`), migrations, backup/restore, portable mode | `src-tauri/src/lib.rs`, `db.rs`, `models.rs`, `src/features/persistence/*` | Chi tiết xem `DATABASE.md`. Capabilities: `src-tauri/capabilities/default.json` chỉ có `["core:default"]`. |
| **Theme & Settings** | CSS tokens, 3 themes, 4 accents, UI scale, font size, compact mode, reduce motion | `src/features/theme/tokens.css`, `themeConfig.ts`, `SettingsView.tsx` | Chi tiết xem `DESIGN_SYSTEM.md`. |

## 3. Dependency, Graph & Performance Invariants
- **Single source of truth của graph:** `useWorkspaceStore` (`nodesById`, `nodeIds`, `subtasksByNodeId`, `edges`). Mọi mutation đi qua `applyGraphMutation()`.
- **Sơ đồ tối giản** mặc định chỉ ẩn cạnh mềm không nhãn khi có đường khác cùng quy tắc và ngưỡng. Đồ thị đầy đủ vẫn dùng cho Inspector, tính điều kiện, lịch sử và lưu trữ. Chế độ tập trung có thể hiện lại các cạnh liên quan.
- **Điều kiện từng cạnh** lấy từ nhiệm vụ nguồn. S-tier thiếu thì dùng nhóm bắt buộc, sau đó toàn bộ nhiệm vụ. Ngưỡng so sánh trước khi làm tròn. Node rỗng cần xác nhận thủ công.
- **Khả dụng** xét AND trên tất cả cạnh vào. Cạnh mềm chưa đạt chỉ cảnh báo. Cạnh cứng chưa đạt khóa hoàn thành, giữ nguyên tiến độ đang học. Màu cạnh và mũi tên phản ánh điều kiện riêng, khi rê chuột hoặc chọn thì tạm chuyển hồng.
- **Cổng** gắn với ID cạnh. Vị trí cổng và các điểm gấp là dữ liệu hiển thị. Auto Layout chỉ ghi vị trí node và hỗ trợ hoàn tác.
- **Drag & Save:** `setNodePositionLive` chỉ cập nhật RAM ở 60fps; `commitNodePositionsDrag` khi thả chuột mới ghi 1 bước Undo và kích hoạt debounce save (`160ms`). Đóng app kích hoạt `RunEvent::Exit` → `PRAGMA wal_checkpoint(TRUNCATE)`.
- **Reference stability:** `areNodeMetricsEqual` giữ nguyên tham chiếu `nodeMetricsById[id]` cho các node không đổi khi tick 1 subtask (được kiểm tra bởi test 100 nodes / 3,000 subtasks).
- **Các lỗi graph từng gặp và đã xử lý:**
  1. React StrictMode double-mount gây tạo trùng seed project → sửa bằng `bootstrapWorkspaceSingleFlight` trong `useWorkspaceStore.ts`.
  2. Selector Zustand trả mảng mới (`.filter()`) gây infinite re-render trong `CreateProjectModal.tsx` → sửa bằng `useMemo`.
  3. React Flow minimap trống & canvas lệch khi mở Inspector → lưu và truyền `measured` dimensions vào `rfNodes` + callback `nodeColor` trong `RoadmapCanvas.tsx`.

## 4. Extension Points (Tương lai — Chưa triển khai sync mạng)
- `IPersistenceAdapter` (`src/features/persistence/persistenceTypes.ts`): bọc thêm sync adapter (CRDT/remote) không cần sửa UI.
- `WorkspaceBackupPayload` (`backupVersion: '1.0'`) và `RoadmapImportPayload` (`schemaVersion: '1.0'`): định dạng trao đổi chuẩn với Elnope Harness.
- Stable prefixed IDs (`proj_`, `node_`, `sub_`, `edge_`) + `createdAt`/`updatedAt` + `ProjectRecord.settings` / `workspace_meta`.

## Markdown sync 1.5.0
markdownSyncEngine parses an editable graph, matches anchors before normalized titles and checks the selected graph again. The UI supplies timestamps and an ID prefix. applyMarkdownSyncDiff performs one graph mutation through the existing history, progress and persistence path. No database schema changes.
