# Kế hoạch hôm nay

## Kết nối Google Sheets

1. Bảng tính đã được cấu hình: https://docs.google.com/spreadsheets/d/1ufs5q9e4jghKnwqpBTPgQmByX2xRVtvq9bdnbFLxg0Y/edit (tab `Trang tính1`).
2. Trong Google Cloud Console, bật **Google Sheets API**, cấu hình OAuth consent screen và tạo OAuth Client ID loại **Web application**. Thêm origin chính xác của website (ví dụ `http://localhost:3000` và domain GitHub Pages) vào **Authorized JavaScript origins**. Nếu ứng dụng ở chế độ Testing, thêm tài khoản Google của bạn vào test users.
3. Khi mở ứng dụng, nhập OAuth Client ID vào hộp thoại rồi bấm **Lưu và kết nối**. Chấp thuận quyền truy cập Sheets với tài khoản có quyền sửa bảng tính.

Ứng dụng lưu kế hoạch ở `Trang tính1!B1` và tiến độ ở `Trang tính1!B2`. Nếu bảng tính chưa có dữ liệu, lần kết nối đầu tiên chuyển dữ liệu cũ từ trình duyệt lên Sheets. Sau mỗi lần tải trang, bấm **Kết nối Google Sheets** để cấp phiên truy cập mới. Client ID và ID bảng tính được giữ trong trình duyệt; không lưu access token hoặc mật khẩu vào mã nguồn.

Website tĩnh gồm hai trang:

- `index.html`: kế hoạch đúng ngày hiện tại theo múi giờ Việt Nam.
- `week.html`: tổng quan thứ Hai–Chủ Nhật, trạng thái từng việc và tỷ lệ hoàn thành.
- `manage.html`: khôi phục kế hoạch mẫu hoặc import file JSON.

Checkbox và kế hoạch được lưu trong Google Sheets sau khi kết nối.

## Chạy trên máy

Không mở trực tiếp `index.html` vì trình duyệt có thể chặn việc đọc `plan.json`. Chạy một web server tĩnh trong thư mục này, ví dụ:

```powershell
npx serve .
```

## Đưa lên GitHub Pages

1. Tạo repository GitHub và đưa toàn bộ nội dung thư mục này lên nhánh `main`.
2. Mở **Settings → Pages**.
3. Khi mở ứng dụng, nhập OAuth Client ID vào hộp thoại rồi bấm **Lưu và kết nối**. Chấp thuận quyền truy cập Sheets với tài khoản có quyền sửa bảng tính.
4. Chọn nhánh `main`, thư mục `/ (root)`, rồi **Save**.

## Cấu trúc file JSON

File import phải có đủ bảy ngày. Mỗi việc cần `id`, `time` và `task`:

```json
{
  "version": 1,
  "title": "Hôm nay",
  "schedule": {
    "monday": [{ "id": "work", "time": "08:15–17:00", "task": "Đi làm" }],
    "tuesday": [],
    "wednesday": [],
    "thursday": [],
    "friday": [],
    "saturday": [],
    "sunday": []
  }
}
```

`id` chỉ cần không trùng trong cùng một ngày.
