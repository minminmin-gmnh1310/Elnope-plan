# AI_IMPORT_SCHEMA — Elnope Flow Roadmap JSON Schema v1.0

Tài liệu này mô tả **định dạng JSON chính thức** mà Elnope Flow chấp nhận khi import roadmap (từ ChatGPT, Gemini, Claude hoặc bất kỳ AI/công cụ nào). Nguồn sự thật (source of truth) trong code: [`src/features/import-export/schema.ts`](src/features/import-export/schema.ts) (Zod) và [`importEngine.ts`](src/features/import-export/importEngine.ts) (validate ngữ nghĩa).

## 1. Cấu trúc tổng quát

```json
{
  "schemaVersion": "1.0",
  "project": { ... },
  "nodes": [ ... ],
  "edges": [ ... ]
}
```

| Trường | Kiểu | Bắt buộc | Ghi chú |
|---|---|---|---|
| `schemaVersion` | string | Có | Phải chính xác `"1.0"` |
| `project` | object | Có | Metadata dự án |
| `nodes` | array | Có | 1–500 node |
| `edges` | array | Không | 0–2500 dependency, mặc định `[]` |

## 2. `project`

| Trường | Kiểu | Bắt buộc | Mặc định | Ghi chú |
|---|---|---|---|---|
| `name` | string (1–180) | Có | — | |
| `description` | string | Không | `""` | |
| `icon` | string | Không | `"Network"` | Tên Lucide icon (xem §6) |
| `color` | enum màu | Không | `"purple"` | Xem §5 |
| `dependencyMode` | `"soft"` \| `"hard"` | Không | `"soft"` | |
| `priorities` | array | Không | S/A/B/C | Priority tùy chỉnh cho project |

`priorities[]`: `{ code (1–12 ký tự), label, description?, colorToken?, order? }`.

## 3. `nodes[]`

| Trường | Kiểu | Bắt buộc | Mặc định |
|---|---|---|---|
| `id` | string (1–120), **duy nhất** | Có | — |
| `title` | string (1–240) | Có | — |
| `description` | string | Không | `""` |
| `icon` | string | Không | `"BookOpen"` |
| `color` | enum màu | Không | `"purple"` |
| `status` | `not_started` \| `in_progress` \| `completed` \| `blocked` \| `on_hold` | Không | `not_started` |
| `manualCompleted` | boolean | Không | `false` — chỉ có ý nghĩa với node 0 subtask |
| `position` | `{ "x": number, "y": number }` | Không | **Tự động Auto Layout (Dagre, top→bottom) nếu thiếu** |
| `referencesText` | string | Không | `""` |
| `references` | `[{ title, url?, note? }]` | Không | `[]` |
| `notes` | string | Không | `""` |
| `deadline` | string `YYYY-MM-DD` \| null | Không | `null` |
| `subtasks` | array (≤ 2000/node) | Không | `[]` |

### `nodes[].subtasks[]`

| Trường | Kiểu | Bắt buộc | Mặc định |
|---|---|---|---|
| `id` | string, duy nhất toàn file | Không | sinh tự động |
| `title` | string (1–400) | Có | — |
| `description` | string | Không | `""` |
| `required` | boolean | Không | `false` — bắt buộc độc lập với priority |
| `completed` | boolean | Không | `false` |
| `status` | `todo` \| `in_progress` \| `done` | Không | suy ra từ `completed` |
| `priority` | string — phải nằm trong danh sách priority của project | Không | `"A"` |
| `notes` | string | Không | `""` |
| `referenceUrl` | string | Không | `""` |
| `deadline` | string \| null | Không | `null` |
| `estimatedMinutes` | integer 1–100000 \| null | Không | `null` |

Thứ tự trong mảng = thứ tự hiển thị.

## 4. `edges[]`

| Trường | Kiểu | Bắt buộc | Ghi chú |
|---|---|---|---|
| `id` | string | Không | |
| `source` | node id | Có | Điều kiện tiên quyết |
| `target` | node id | Có | Node phụ thuộc |
| `label` | string | Không | |
| `sourceHandle`, `targetHandle` | string | Không | Cả cặp `out:<id>` và `in:<id>` hoặc bỏ cả hai |
| `dependencyType` | soft, hard hoặc null | Không | null kế thừa dự án |
| `requirement` | all, required, s-tier hoặc threshold | Không | all |
| `threshold` | số nguyên 1–100 | Khi dùng threshold | Bỏ trống hoặc null cho quy tắc khác |

`source → target` xác định nguồn tiên quyết. Cạnh mềm cảnh báo, cạnh cứng khóa hoàn thành. Đồ thị phải là DAG. Import tạo mã nội bộ mới và tái tạo cặp cổng theo mã cạnh mới. Markdown dùng chú thích HTML để giữ dấu bắt buộc và quy tắc cạnh.

## 5. Màu node hợp lệ

`blue`, `purple`, `orange`, `yellow`, `red`, `green`, `pink`, `teal`, `indigo`.

## 6. Icon gợi ý (Lucide)

`BookOpen, Sigma, Calculator, BarChart3, Target, TrendingUp, Cpu, Brain, ShieldCheck, Sparkles, Network, Layers, Code2, Terminal, Database, Compass, Flag, Lightbulb, GraduationCap, Languages, Rocket, Puzzle, GitBranch, CheckCircle2`. Tên không hợp lệ sẽ hiển thị icon mặc định `BookOpen` (không gây lỗi).

## 7. Quy tắc validate (lỗi sẽ chỉ rõ đường dẫn trường, ví dụ `nodes[2].subtasks[4].priority`)

1. JSON hợp lệ (cho phép bọc trong khối ```` ```json ```` ). Không dùng `eval`, không thực thi bất kỳ nội dung nào.
2. Kích thước tối đa **5 MB**; tối đa 500 nodes, 15 000 subtasks, 2 500 edges.
3. `schemaVersion` = `"1.0"`.
4. Đủ trường bắt buộc, đúng kiểu, đúng enum `status`/`color`.
5. Không trùng `id` node; không trùng `id` subtask.
6. `priority` thuộc danh sách priority của project.
7. Edge không tham chiếu node không tồn tại, không self-loop, không trùng cặp `source→target`.
8. Không có **vòng lặp phụ thuộc** — lỗi in ra đường đi vòng, ví dụ `A → B → C → A`.

## 8. An toàn khi import

- Import luôn tạo **project mới** với ID nội bộ mới — không bao giờ ghi đè project hiện có.
- Có bước **preview** và người dùng phải xác nhận.
- Ghi vào SQLite trong **một transaction**; lỗi giữa chừng → rollback, không để lại dữ liệu dở dang.

## 9. Ví dụ tối thiểu hợp lệ

```json
{
  "schemaVersion": "1.0",
  "project": { "name": "Học Rust" },
  "nodes": [
    { "id": "basics", "title": "Cú pháp cơ bản", "subtasks": [ { "title": "Ownership", "priority": "S" } ] },
    { "id": "async", "title": "Async Rust", "subtasks": [ { "title": "Tokio runtime", "priority": "A" } ] }
  ],
  "edges": [ { "source": "basics", "target": "async" } ]
}
```

Seed project tham chiếu đầy đủ: [`seed-ai-math-roadmap.json`](src/features/import-export/data/seed-ai-math-roadmap.json).

## 10. Markdown có cấu trúc (định dạng import thay thế)

```markdown
# Tên dự án
Mô tả (tùy chọn)

## Tên Node 1
- [S] Nhiệm vụ bắt buộc
- [x] [A] Nhiệm vụ đã xong
Tài liệu: Chương 1 trang 10–20

## Tên Node 2
- [B] Nhiệm vụ bổ trợ

## Dependencies
- Tên Node 1 -> Tên Node 2
```

Markdown được chuyển sang JSON v1.0 rồi đi qua **cùng một bộ validate**. Export Markdown của app có thể import lại.

## 11. Versioning

Thay đổi không tương thích → tăng `schemaVersion` (ví dụ `"2.0"`) và thêm migrator `v1 → v2` trong `importEngine.ts`; không bao giờ phá vỡ khả năng đọc file `1.0` cũ.

## 12. Sync-Ready Markdown (1.5.0)

Dùng **Cập nhật dự án hiện tại** cho cú pháp sau. Xuất Markdown thường và JSON v1.0 vẫn dùng định dạng cũ.

~~~markdown
# Học toán
## Đại số <!-- ef-node: node_1 -->
- [x] [S] Véc-tơ <!-- ef-sub: sub_1 required -->
> Ghi chú của mục
## Giải tích
### Đọc thêm
- Đạo hàm
Tài liệu: [Bài giảng](https://example.org)
## Dependencies
- Đại số → Giải tích <!-- ef: soft threshold 75 -->
~~~

Mã minh họa phải được thay bằng mã trong bản xuất. Giữ mã khi đổi tên, bỏ mã cho mục mới. Mã lạ hoặc trùng bị từ chối. Khi thiếu mã, so tên sau khi chuẩn hóa khoảng trắng và chữ hoa thường, đối chiếu nhiệm vụ trong từng mục. Nhiệm vụ mới mặc định A. Hỗ trợ cả hai thứ tự mức ưu tiên và dấu tích, tiêu đề con thành ghi chú, liên kết HTTP(S) trong Tài liệu hoặc References và khối markdown có ba dấu huyền. Kết nối dùng tên hoặc số thứ tự từ 1. Ghi chú nhiều dòng dùng tiền tố >. Chỉ bổ sung vẫn có thể cập nhật nội dung trùng, không đề xuất xóa. Đồng bộ đề xuất xóa phần thiếu. Kiểm tra DAG trước và sau lựa chọn.
