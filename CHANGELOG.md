# Changelog

Tất cả thay đổi đáng chú ý của Elnope Flow. Định dạng theo [Keep a Changelog](https://keepachangelog.com/), phiên bản theo SemVer.

## [1.5.0] — 2026-12-17

- Xuất Markdown có mã định danh, tạo yêu cầu chỉnh sửa kèm nhiều nguồn và cập nhật dự án hiện tại.
- Xem trước từng thay đổi, giữ dấu tích đã hoàn thành, kiểm tra vòng lặp và hoàn tác một lần.

## [1.4.1] — 2026-12-17

- Thêm thư mục riêng cho tệp xuất dự án trên Windows, nút mở thư mục và đánh số tệp trùng tên.

## [1.4.0] — 2026-12-16

- Giữ kế hoạch đang sửa khi ghi thất bại và cho phép thử lưu lại trước khi chuyển kế hoạch hoặc thoát.
- Thêm thẻ chuyển nhanh, ghim bằng dấu sao, thư mục và thùng rác có khôi phục.

## [1.3.0] — 2026-12-16

- Thêm mục lục node trên Roadmap. Thanh bên tự thu gọn khi mở chi tiết trong cửa sổ hẹp.
- Tìm không dấu trên sơ đồ, bảng lệnh và danh sách nhiệm vụ. Dùng phím lên xuống và Enter để mở kết quả trên sơ đồ.
- Tổng quan nhóm việc tiếp theo theo node. Nút Còn trong bảng chi tiết lọc nhanh nhiệm vụ chưa xong.
- Giảm viền và nền lồng nhau trên sáu màn hình. Thêm mẫu màu trong Cài đặt, đưa các tùy chọn ít dùng vào phần mở rộng.

## [1.2.0] — 2026-12-16

- Giảm độ bão hòa của nền tím, dùng hồng cho hành động chính và node đang chọn. Nội dung thẻ thay đổi theo độ thu phóng.
- Gom các nút thu phóng, thêm tỷ lệ hiện tại và cho chọn hướng bố trí. Tìm bằng Ctrl+F rồi nhấn Enter để mở node.
- Mở bảng chi tiết vẫn thấy node đang chọn. Đóng bảng bỏ chọn node và đổi node đặt lại bộ lọc nhiệm vụ.
- Tăng diện tích bấm cho nhiệm vụ. Thêm xác nhận trước khi cập nhật hàng loạt tại trang Nhiệm vụ, xóa node trong bảng chi tiết và xóa bản sao lưu.

## [1.1.0] — 2026-12-16

- Thêm Sơ đồ tối giản và Toàn bộ. AI Mathematics hiển thị 9 cạnh mặc định, giữ đủ 12 cạnh trong dữ liệu và Inspector.
- Tách tiến độ khỏi điều kiện tiên quyết. Có thể đặt loại mềm/cứng, toàn bộ nhiệm vụ, nhiệm vụ bắt buộc, S-tier hoặc ngưỡng phần trăm cho từng cạnh.
- Đổi màu và tooltip theo điều kiện nguồn. Thêm chế độ xem tiên quyết trực tiếp, gián tiếp và các node sẽ mở khóa.
- Cổng riêng từng cạnh, định tuyến tránh node, Auto Layout bằng ELK và sao lưu tự động trước khi nâng cấp SQLite lên V2.

## [1.0.0] — 2026-12-16

### Added
- Ứng dụng desktop Tauri 2 + React 18 + TypeScript strict + Vite + Tailwind + React Flow (@xyflow/react 12) + Zustand + Zod + Dagre.
- SQLite local (rusqlite bundled): WAL, foreign keys, migration v1, transaction cho mọi ghi hàng loạt, WAL checkpoint khi đóng app.
- Cấu trúc Workspace → Project → Node → Subtasks; subtask không hiển thị trên canvas.
- Canvas: pan/zoom, kéo thả, kết nối dependency, multi-select (Shift/Ctrl), Space + drag, dot grid, minimap, Auto Layout (TB/LR), Zoom to Fit, context menu, tìm node (Ctrl+F), ghi nhớ viewport theo project.
- Custom node memo: icon, tên, `x/y tasks — %`, thanh tiến độ thật, trạng thái, chip priority, deadline, handles.
- Inspector bên phải kéo giãn được: tên, mô tả, màu, icon, trạng thái, deadline, tiến độ, subtasks, tiên quyết/phụ thuộc, tài liệu, ghi chú.
- Node: tạo/sửa/xóa/nhân bản/đổi tên/đổi màu & icon/copy-paste/undo-redo/autosave vị trí/hoàn thành thủ công cho node 0 subtask.
- Dependency engine DAG: chặn self-loop, trùng cạnh, node không tồn tại, vòng lặp (báo đường đi vòng); Soft (mặc định) / Hard dependency; highlight cạnh liên quan.
- Subtask: Enter để thêm, paste nhiều dòng (`[S]`, `[x]`), inline edit, kéo thả sắp xếp, nhân bản, xóa, chuyển node, tìm kiếm, lọc priority/trạng thái, đánh dấu hàng loạt, ẩn đã xong, chi tiết (mô tả, ghi chú, link, deadline, thời gian dự kiến).
- Priority S/A/B/C mặc định + tùy chỉnh theo project.
- Progress engine: node, project (Σ subtasks), theo tier (tiến độ vs cơ cấu tách biệt), ready/blocked nodes.
- Quản lý project: tạo, đổi tên, nhân bản, lưu trữ/khôi phục, xóa có xác nhận, yêu thích, gần đây, template hệ thống + template cá nhân.
- AI Import: sinh prompt chuẩn, dán JSON (hỗ trợ khối ```json), validate Zod + ngữ nghĩa, preview, xác nhận, tạo project trong transaction, auto layout khi thiếu vị trí. Import Markdown có cấu trúc. Export JSON (round-trip), Markdown, SVG, PNG 2x.
- Backup/restore toàn workspace (snapshot JSON + bản SQLite `VACUUM INTO`, file `.json` xuất/nhập), tự động sao lưu hằng ngày (giữ 7 bản).
- Dashboard, Nhiệm vụ (ảo hóa, xuyên node), Thống kê, Cài đặt (3 theme, 4 accent, UI scale, font size, compact, grid, edge style, reduce motion, autosave), Command Palette (Ctrl+K), phím tắt.
- Seed project "AI Mathematics — S & A Tier Roadmap" (9 nodes, 135 subtasks, 74 S / 61 A, 12 edges) tạo bằng chính import engine, chỉ một lần.
- Tài liệu: README, AGENTS, ARCHITECTURE, DESIGN_SYSTEM, AI_IMPORT_SCHEMA, AI_PROMPT_TEMPLATE, IMPLEMENTATION_STATUS.

### Fixed (trong quá trình QA)
- Seed project có thể bị tạo 2 lần khi React StrictMode gọi khởi tạo song song → single-flight bootstrap.
- Minimap trống và canvas lệch khi mở Inspector → truyền kích thước đo được (`measured`) cho React Flow.
- Thanh tiến độ trên toolbar bị ẩn ở màn hình 13.5" → thu gọn nhãn nút phụ.
- Vòng lặp render do selector Zustand trả mảng mới (`CreateProjectModal`).
- Thay đổi chưa lưu có thể mất khi đóng cửa sổ → chặn close, flush rồi mới destroy.
