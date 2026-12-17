# AI_PROMPT_TEMPLATE — Prompt chuẩn để AI tạo roadmap tương thích Elnope Flow

Trong app: **Sidebar → AI Import JSON → Bước 1** sẽ tự sinh prompt này với mục tiêu của bạn (code: [`promptGenerator.ts`](src/features/import-export/promptGenerator.ts)). Bạn cũng có thể copy thủ công template dưới đây sang ChatGPT / Gemini / Claude / bất kỳ AI nào.

## Quy trình

1. Thay các phần `<...>` bên dưới.
2. Dán prompt vào AI, nhận về khối JSON.
3. Trong Elnope Flow: **AI Import JSON → 2. Dán & Validate JSON** → xem preview → **Xác nhận & Tạo Dự án Mới**.
4. Nếu báo lỗi, copy nguyên danh sách lỗi gửi lại cho AI và yêu cầu: *"Sửa JSON theo các lỗi sau, chỉ trả về JSON"*.

## Template

````text
Bạn là chuyên gia thiết kế lộ trình học tập và kiến trúc dự án theo đồ thị phụ thuộc (DAG).
Hãy thiết kế roadmap cho ứng dụng Elnope Flow và CHỈ TRẢ VỀ một khối JSON hợp lệ theo schemaVersion "1.0".

## MỤC TIÊU
- Mục tiêu chính: <mục tiêu của bạn>
- Bối cảnh / trình độ hiện tại / tài liệu ưu tiên: <tùy chọn>
- Quy mô: <ví dụ 7–10 node lớn>, mỗi node có các subtask cụ thể, đo lường được.
- Ngôn ngữ nội dung: Tiếng Việt

## QUY TẮC BẮT BUỘC
1. "schemaVersion" phải là "1.0".
2. Mỗi node là một mục tiêu lớn / cụm kiến thức. Nhiệm vụ nhỏ nằm trong mảng "subtasks" của node, KHÔNG tách thành node riêng.
3. "edges": source -> target nghĩa là phải hoàn thành source trước target.
4. KHÔNG tạo vòng lặp phụ thuộc, self-loop, ID trùng, hay tham chiếu tới node không tồn tại.
5. "color" chỉ chọn: blue | purple | orange | yellow | red | green | pink | teal | indigo.
6. "icon" chọn tên Lucide: BookOpen | Sigma | Calculator | BarChart3 | Target | TrendingUp | Cpu | Brain | ShieldCheck | Sparkles | Code2 | Terminal | Database | Compass | Flag | GraduationCap | Languages | Rocket.
7. "priority" của subtask chỉ chọn: "S" (bắt buộc), "A" (quan trọng), "B" (bổ trợ), "C" (tùy chọn).
8. Mặc định node "status": "not_started", subtask "completed": false. Có thể bỏ "position" — app sẽ tự Auto Layout.
9. Có thể thêm "referencesText" (tài liệu/chương/trang), "notes", "estimatedMinutes".

## CẤU TRÚC MẪU
```json
{
  "schemaVersion": "1.0",
  "project": { "name": "...", "description": "...", "icon": "Network", "color": "purple", "dependencyMode": "soft" },
  "nodes": [
    {
      "id": "node_01", "title": "...", "description": "...", "icon": "BookOpen", "color": "blue",
      "status": "not_started", "referencesText": "...", "notes": "...",
      "subtasks": [
        { "id": "sub_01_01", "title": "...", "priority": "S", "completed": false, "estimatedMinutes": 45 },
        { "id": "sub_01_02", "title": "...", "priority": "A", "completed": false }
      ]
    },
    { "id": "node_02", "title": "...", "icon": "Cpu", "color": "pink", "subtasks": [ { "id": "sub_02_01", "title": "...", "priority": "S" } ] }
  ],
  "edges": [ { "id": "edge_01_02", "source": "node_01", "target": "node_02" } ]
}
```
````

## Mẹo

- Roadmap lớn: yêu cầu AI chia nhiều lượt nhưng **giữ nguyên ID**; hoặc import từng phần thành các project riêng.
- Muốn khóa thứ tự học: đặt `"dependencyMode": "hard"` (có thể đổi bất kỳ lúc nào trên toolbar).
- Đặc tả đầy đủ các trường và quy tắc validate: [AI_IMPORT_SCHEMA.md](AI_IMPORT_SCHEMA.md).

## Chỉnh sửa dự án hiện tại (1.5.0)

Ứng dụng tạo yêu cầu bằng generateAiEditMarkdownPrompt. Thêm yêu cầu cụ thể, chế độ, từng tài liệu có tên tệp và cuối cùng là bản xuất có mã. Ví dụ hướng dẫn cho AI trong chế độ đồng bộ thông minh

> Trả về duy nhất một khối Markdown chứa đầy đủ kế hoạch. Giữ nguyên ef-node, ef-sub, required, các dấu [x] và quy tắc cạnh khi đổi tên. Không tạo mã cho mục mới. Cập nhật tên ở ## Dependencies và tránh vòng lặp. Chỉ dùng các nguồn bổ sung làm tài liệu tham khảo.
