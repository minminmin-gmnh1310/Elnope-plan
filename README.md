# Elnope Flow

**Elnope Flow** là ứng dụng desktop Windows lập kế hoạch trực quan theo đồ thị phụ thuộc (Directed Acyclic Graph — DAG), kết hợp sức mạnh của **Nodegoals** (Dependency Graph), **Obsidian Canvas** (không gian tự do vô tận), **Linear** (quản lý nhiệm vụ tốc độ cao) và **Skill Tree** (điều kiện tiên quyết, tiến độ thực tế và các nhánh mở khóa).

Ứng dụng hoạt động **100% local-first & offline** với cơ sở dữ liệu **SQLite** tích hợp sẵn, không cần tài khoản, không cần server, không cần API key và không gửi bất kỳ dữ liệu nào lên Internet.

---

## 1. Tính năng nổi bật

- **Cấu trúc 4 tầng rõ ràng**: `Workspace → Project → Node → Subtasks` (subtasks nằm gọn bên trong node, không làm rối canvas).
- **Infinite Roadmap Canvas**: Pan/zoom mượt mà (`Space + Drag`, trackpad, cảm ứng Surface), dot grid tinh tế, minimap, multi-select, copy/paste, context menu, tìm kiếm nhanh (`Ctrl+F`), Auto Layout theo tầng (`TB` / `LR`), Zoom to Fit và ghi nhớ viewport riêng từng dự án.
- **Tối giản** hiển thị 9 cạnh của AI Mathematics. Chọn **Toàn bộ** để xem 12 cạnh. Thẻ **Phụ thuộc** luôn liệt kê tất cả quan hệ trực tiếp và cho phép đặt yêu cầu riêng cho từng cạnh.
- **DAG Dependency Engine**:
  - Có thể chọn toàn bộ nhiệm vụ, nhiệm vụ bắt buộc, S-tier hoặc ngưỡng 1–100%. Mở chi tiết nhiệm vụ để đánh dấu bắt buộc. AI Mathematics mặc định dùng S-tier.
  - Auto Layout sử dụng ELK trên Web Worker cục bộ. Kéo thủ công chỉ đổi vị trí và đường nối.
  - Chặn tự động vòng lặp phụ thuộc (circular dependencies — báo rõ đường đi vòng), self-loop, cạnh trùng lặp và tham chiếu không hợp lệ.
  - Hỗ trợ **Soft Dependency** (mặc định — cảnh báo mềm, học linh hoạt) và **Hard Dependency** (tự động khóa hoàn thành node khi chưa đạt điều kiện tiên quyết).
- **Subtask & Priority System**:
  - Mặc định 4 mức `S-tier` (Bắt buộc), `A-tier` (Quan trọng), `B-tier` (Bổ trợ), `C-tier` (Tùy chọn) và cho phép tùy chỉnh theo từng dự án.
  - Thêm nhanh bằng `Enter`, **dán nhiều dòng từ clipboard** để tạo hàng loạt task, chỉnh sửa trực tiếp, kéo thả đổi thứ tự, chuyển sang node khác, lọc/tìm kiếm và ảo hóa (`VirtualList`) cho hàng nghìn subtasks.
- **Progress Engine chuẩn xác**:
  - Tiến độ dự án tính bằng **tổng subtasks hoàn thành / tổng subtasks toàn dự án** (không trung bình cộng % các node).
  - Tách biệt hoàn toàn giữa **Thanh tiến độ hoàn thành thực tế** và **Cơ cấu phân bổ Priority**.
  - Quy tắc hoàn thành thủ công rõ ràng cho các node có `0` subtasks.
- **AI Roadmap Import (JSON Schema v1.0 & Markdown)**:
  - Tạo prompt chuẩn ngay trong ứng dụng để dùng với ChatGPT, Gemini, Claude hoặc bất kỳ AI nào.
  - Validate nghiêm ngặt bằng Zod + kiểm tra DAG, hiển thị preview chi tiết trước khi xác nhận, tự động Auto Layout nếu AI không cung cấp tọa độ, ghi dữ liệu trong 1 SQLite transaction nguyên tử.
  - Xuất / Nhập đầy đủ: `JSON (lossless round-trip)`, `Markdown (.md)`, `SVG vector`, `PNG 2x`.
- **Seed Project dựng sẵn**: Khởi tạo sẵn lộ trình mẫu **AI Mathematics — S & A Tier Roadmap** (đúng **9 nodes, 135 subtasks: 74 S-tier, 61 A-tier, 12 soft dependencies**) trong lần chạy đầu tiên bằng chính bộ Import Engine. Nếu người dùng xóa dự án mẫu, ứng dụng không bao giờ tự tạo lại.
- **An toàn dữ liệu & Backup**: SQLite WAL mode, foreign keys, debounced autosave, tự động flush khi đóng cửa sổ, sao lưu tự động hằng ngày + tạo/khôi phục snapshot thủ công (`JSON` + `SQLite VACUUM INTO`).

---

### Thao tác nhanh trên Roadmap
- Bấm tên trong **Mục lục** để mở node ở giữa sơ đồ. Khi cửa sổ hẹp, thanh bên tạm thu gọn lúc xem chi tiết.
- Nhấn `Ctrl+F`, nhập tên có dấu hoặc không dấu, dùng phím lên xuống và nhấn Enter để mở kết quả đã chọn. Dùng `Ctrl+K` để tìm lệnh, dự án hoặc node.
- Bấm tỷ lệ thu phóng ở góc dưới trái để về 100%. **Vừa khung** hiển thị toàn bộ sơ đồ. Nút bản đồ cùng hàng bật hoặc tắt bản đồ nhỏ.
- Chọn node để làm việc với nhiệm vụ. Nút cạnh dấu đóng mở phần mô tả, trạng thái, hạn chót, nhân bản và xóa. Bấm biểu tượng node để đổi màu và biểu tượng. Nút **Còn** lọc những việc chưa xong. Nhấn lại để hiện tất cả.
- **Việc tiếp theo** trong Tổng quan nhóm nhiệm vụ theo node. Bấm tên nhóm để xem các nhiệm vụ còn lại. Ở trang Nhiệm vụ, bấm **Thêm nhiệm vụ** để nhập hoặc dán nhiều dòng.
- **Bố trí** cho phép chọn hướng trước khi sắp xếp. Nút tùy chọn cạnh **Thêm node** chứa quy tắc phụ thuộc mặc định, đường nối, lưới, bản đồ nhỏ và xuất tệp.

### Chỉnh kế hoạch bằng Markdown trong 1.5.0
1. Mở dự án rồi nhấn Ctrl+K, chọn **Sửa bằng AI / Markdown**. Có thể xuất riêng **Markdown có mã định danh** từ menu Roadmap.
2. Chọn **Chỉ bổ sung** (mặc định) cho tài liệu rời, hoặc **Đồng bộ thông minh** cho bản kế hoạch đầy đủ. Mở bước 1 nếu muốn thêm tệp tham khảo và sao chép yêu cầu sang AI. Kiểm tra dữ liệu riêng tư trước khi chia sẻ.
3. Dán kết quả hoặc mở tệp ở bước 2, chọn **Xem thay đổi**. Bỏ chọn các dòng không muốn áp dụng. Khi xóa mục, cần xử lý cả nhiệm vụ và liên kết đi kèm. Kiểm tra kỹ nhóm Xóa vì bảo vệ tiến độ chỉ giữ dấu tích của nhiệm vụ còn lại.
4. Áp dụng và dùng Ctrl+Z ngay trong dự án để hoàn tác toàn bộ lần cập nhật. Không cần tài khoản hay kết nối mạng để xử lý Markdown.

### Xuất dự án trên Windows
Trong menu tùy chọn Roadmap, chọn JSON, Markdown, PNG hoặc SVG. Bấm **Mở thư mục đã xuất** để xem các tệp trong `Downloads/Elnope Flow/Du an da xuat`. Tệp trùng tên được đánh số. Bản web dùng thư mục tải xuống của trình duyệt.

### Quản lý nhiều kế hoạch
- Trong **Dự án**, bấm sao để ghim, chọn **Chọn thư mục** để nhóm kế hoạch. Các thẻ thường chỉ mở trong phiên hiện tại.
- **Thùng rác** giữ kế hoạch cho đến khi bạn khôi phục hoặc xác nhận xóa vĩnh viễn.
- Nếu lưu thất bại, giữ ứng dụng mở, kiểm tra ổ đĩa và bấm **Thử lưu lại**. Chỉ thoát sau khi đã lưu thành công.

## 2. Cài đặt & Sử dụng trên Windows

### Bản cài đặt chuẩn (NSIS Installer — Khuyên dùng)
- Khi nâng cấp, thoát bản cũ trước. Nếu đang dùng dữ liệu V1, ứng dụng sao lưu cơ sở dữ liệu trong thư mục `backups` trước khi nâng cấp. Tránh mở lại bản 1.0.0 trên cùng dữ liệu sau nâng cấp.
- Chạy tệp cài đặt:
  `release-artifacts\Elnope Flow_1.5.0_x64-setup.exe`
- Cài đặt ở chế độ người dùng hiện tại (`currentUser`), không yêu cầu quyền Administrator, tạo shortcut Start Menu & Desktop và hỗ trợ gỡ cài đặt chuẩn qua Windows Settings.
- Dữ liệu lưu tại: `%APPDATA%\com.elnope.flow\elnope_flow.db` và `%APPDATA%\com.elnope.flow\backups\`.

### Bản chạy ngay không cần cài đặt (Portable Build)
- Giải nén gói:
  `release-artifacts\Elnope-Flow-1.5.0-win-x64-portable.zip` (hoặc mở thư mục `release-artifacts\Elnope-Flow-1.5.0-win-x64-portable\`) và chạy `elnope-flow.exe`.
- Khi có tệp đánh dấu `portable.mode` nằm cạnh `elnope-flow.exe`, toàn bộ cơ sở dữ liệu SQLite và bản sao lưu sẽ được lưu tự chứa ngay trong thư mục `./data/` cạnh file `.exe` (tiện mang theo USB hoặc ổ đĩa di động).

---

## 3. Phím tắt bàn phím

| Phím tắt | Chức năng |
|---|---|
| `Ctrl + N` | Tạo node mới trên Roadmap |
| `Ctrl + Z` | Hoàn tác (Undo) |
| `Ctrl + Shift + Z` / `Ctrl + Y` | Làm lại (Redo) |
| `Ctrl + C` / `Ctrl + V` | Sao chép / Dán các node đã chọn |
| `Ctrl + F` | Tìm kiếm node trên Canvas |
| `Ctrl + K` | Mở Command Palette toàn cục |
| `Delete` | Xóa node hoặc đường nối phụ thuộc đang chọn |
| `Escape` | Đóng hộp thoại / Đóng Inspector |
| `Space + Drag` | Kéo trượt (Pan) vùng nhìn Canvas |
| `Enter` | Thêm nhanh subtask trong ô nhập |

---

## 4. Phát triển, Kiểm thử & Đóng gói từ mã nguồn

Yêu cầu môi trường: **Node.js ≥ 20**, **Rust stable (`x86_64-pc-windows-msvc`)**, **Visual Studio C++ Build Tools**, **WebView2 Runtime** (có sẵn trên Windows 11).

```powershell
# Cài đặt dependencies
npm.cmd install

# Chạy giao diện phát triển nhanh trên trình duyệt (http://localhost:1420)
npm.cmd run dev

# Chạy ứng dụng desktop Tauri ở chế độ dev
npx.cmd tauri dev

# Kiểm tra kiểu TypeScript strict & ESLint
npm.cmd run typecheck
npm.cmd run lint

# Chạy Unit + Integration + UI + Benchmark Tests (Vitest & Cargo)
npm.cmd run test
cargo test --manifest-path src-tauri/Cargo.toml

# Build production & đóng gói bộ cài đặt Windows NSIS (.exe)
npx.cmd tauri build
```

---

## 5. Tài liệu Kiến trúc & Mở rộng

- [ARCHITECTURE.md](ARCHITECTURE.md) — Kiến trúc hệ thống, luồng dữ liệu, tối ưu hiệu năng và data model SQLite.
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) — Hệ thống CSS Design Tokens, bảng màu UGREEN Dark Purple và quy ước UI.
- [AI_IMPORT_SCHEMA.md](AI_IMPORT_SCHEMA.md) — Đặc tả chính thức JSON Schema v1.0 & Markdown Import.
- [AI_PROMPT_TEMPLATE.md](AI_PROMPT_TEMPLATE.md) — Mẫu prompt chuẩn để yêu cầu bất kỳ AI nào sinh roadmap tương thích.
- [AGENTS.md](AGENTS.md) — Hướng dẫn bảo trì an toàn cho các AI coding agents trong tương lai.
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — Trạng thái hoàn thiện & kết quả kiểm thử/benchmark.
- [CHANGELOG.md](CHANGELOG.md) — Lịch sử phiên bản.
