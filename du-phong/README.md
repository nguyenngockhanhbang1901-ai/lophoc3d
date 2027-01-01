# Web dự phòng trên Vercel

Bản thứ hai của Lớp Học Số, chạy trên Vercel với cơ sở dữ liệu Supabase riêng. Web chính vẫn ở
Lovable; Lovable không dùng thư mục này và không đọc `vercel.json`.

- `schema.sql`: bảng, khóa, quyền, kho tệp, chép cấu trúc của web chính. Không có dữ liệu.
- `ham.sql`: ba hàm cho trang "Nạp bản sao lưu", chỉ khóa máy chủ gọi được.
- `csdl.mjs`: Vercel chạy trước khi dựng web. Cơ sở dữ liệu trống thì tạo bảng, có rồi thì thôi.
- `vite.config.ts`: khi `VERCEL=1` thì dùng cơ sở dữ liệu riêng. Thiếu, hoặc trỏ về Lovable, thì dừng.

Trên Vercel cần: kết nối Supabase trong mục Storage (tự điền các biến `SUPABASE_*`, `POSTGRES_*`) và
biến `MA_THIET_LAP` (ít nhất 10 ký tự) để tạo tài khoản giáo viên lần đầu ở `/thiet-lap`.

Khi web chính thêm bảng hoặc cột mới, phải thêm đúng như vậy vào web dự phòng: `csdl.mjs` chỉ tạo
bảng một lần và không tự sửa bảng đã có.

Không đặt dữ liệu học sinh, mật khẩu hay khóa nào vào đây: kho mã này công khai.
