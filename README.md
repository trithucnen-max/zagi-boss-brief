# Zagi Boss Brief

> **Trạng thái: Beta** — Tính năng đang tiếp tục hoàn thiện. Mọi góp ý hoặc báo lỗi vui lòng gửi về email: **dinhthuyduong86@gmail.com**.

Plugin **bản tin điều hành tự động lúc `08:00` sáng & `21:00` tối** gửi tới **1 đích nhận duy nhất** (Zalo, Telegram hoặc WhatsApp), gom gọn tình hình kinh doanh & vận hành trong ngày thành 1 tin nhắn dễ đọc trên điện thoại.

- **Plugin ID:** `io.github.trithucnen-max.boss-brief`
- **Phiên bản:** `v1.0.0`
- **Tương thích:** Zagi `>= 4.0.0`

## 1. Tính năng chính
- **Tách riêng 2 mẫu Sáng vs Tối:**
  - **`08:00` (Khởi động ngày):** tập trung vào *task quá hạn*, *task đến hạn hôm nay*, *task đang làm* và **Top 3 khách chờ phản hồi lâu nhất** (kèm tên, số giờ chờ, trích tin nhắn cuối).
  - **`21:00` (Tổng kết ngày):** báo *số việc đã hoàn thành hôm nay*, *việc đang làm / quá hạn* và các hội thoại còn treo.
- **Chế độ ngày ít việc / cuối tuần:** vẫn gửi **1 dòng ngắn gọn** (`"Mọi thứ đang ổn — không có task quá hạn hay khách chờ phản hồi."`) để anh yên tâm hệ thống vẫn chạy đúng lịch.
- **Chống gửi trùng giờ:** lưu `lastSentSlotKey` (`YYYY-MM-DD:morning|evening`) nên khởi động lại Zagi không bị gửi lặp.
- **Gom dữ liệu liên plugin (tuỳ chọn):** nếu nhập `Zagi API Key`, tự động đọc thêm số **cuộc gọi đã chép lời** (`Zagi Call Transcriber`), **khách im lặng nóng** (`Zagi Follow-up Radar`) và **cảnh báo trực ban nhóm** (`Zagi Group Guard`) — không lỗi nếu chưa cài đủ 3 plugin đó.

## 2. Cài đặt & Cấu hình
1. Cài và bật **Zagi Boss Brief** trong **Kho ứng dụng**.
2. Vào trang **Boss Brief → 1. Cấu hình lịch gửi**:
   - **Giờ sáng / Giờ tối:** mặc định `08:00` và `21:00` (múi giờ `Asia/Ho_Chi_Minh`).
   - **Ngưỡng khách chờ (giờ):** mặc định `2` giờ.
   - **Account ID gửi:** mã tài khoản Zalo / Telegram / WhatsApp dùng để gửi.
   - **Thread ID người / nhóm nhận:** mã hội thoại riêng của anh hoặc nhóm Ban lãnh đạo.
   - **Zagi API Key (tuỳ chọn):** dán key `zgk_*` (có quyền `media:read`, `chat:read`) để gộp số liệu từ các plugin khác.
   - Bật **Tự động gửi bản tin sáng & tối** → bấm **Lưu cấu hình**.

## 3. Hướng dẫn sử dụng
- Bấm **Thử bản tin sáng** hoặc **Thử bản tin tối** để xem trước nội dung thực tế.
- Bấm **Copy** để sao chép nhanh hoặc **Gửi ngay** để bắn thử vào đích nhận đã cấu hình.

## 4. Workflow Nodes
| Node Type | Chức năng | Outputs (`{{ $node.<id>.<field> }}`) |
|---|---|---|
| `boss-brief.generate` | Tạo nội dung bản tin (`morning` \| `evening`) | `slot`, `text`, `unrepliedCount`, `overdueTasks`, `dueTodayTasks`, `doingTasks` |
| `boss-brief.send` | Gửi bản tin tới đích nhận | `ok`, `sentAt`, `targetThreadId` |

## 5. Public REST API
Base URL: `http://127.0.0.1:9900/api/v1/plugins/io.github.trithucnen-max.boss-brief`

| Method | Path | Scope | Mô tả |
|---|---|---|---|
| `GET` | `/status` | `any` | Trạng thái lịch & số bản đã gửi |
| `POST` | `/generate` | `erp:read` | Tạo bản tin xem trước |
| `POST` | `/send` | `chat:send` | Gửi bản tin ngay |

## 6. Lưu ý vận hành
- Lịch chạy nền dùng bộ đếm mỗi 60 giây bên trong Zagi — **Zagi cần đang mở** vào mốc `08:00` / `21:00` để gửi tự động.
