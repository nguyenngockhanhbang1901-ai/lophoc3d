# Kiểm soát đăng nhập theo thiết bị — thiết kế, kiểm thử, giới hạn

## Phạm vi
- Chỉ áp dụng cho **tài khoản thi online của học sinh** (bảng `exam_students`), kể cả khi học sinh
  vào trò chơi trong slide bằng tài khoản thi.
- Không áp dụng cho: bài giảng vào bằng mã lớp (Bài 11, 11.1, 12, 12.1, slide), tài khoản giáo viên.
- Mặc định **tắt**. Giáo viên bật ở trang **Quản lý thiết bị** (`/thiet-bi`), cấu hình chung hoặc theo lớp.

## Khác với bản yêu cầu ban đầu (do kiến trúc hiện có)
| Bản yêu cầu | Thực tế trên web | Lý do |
|---|---|---|
| Supabase Auth + `session_id` của JWT | Phiên tự quản lý trong `exam_student_sessions` (mã băm token) | Học sinh không phải người dùng Supabase Auth |
| Supabase Edge Function | TanStack server function `studentLogin` (chạy phía server, giữ service role) | Toàn bộ API học sinh đã đi qua server functions |
| RLS kiểm tra binding trên từng bảng | Mọi API học sinh đều qua `sessionStudent()`; khi liên kết bị gỡ, **phiên bị xóa ngay trong cùng giao dịch** → yêu cầu kế tiếp bị từ chối | Bảng học sinh vốn chỉ service_role truy cập; không cần thêm truy vấn mỗi yêu cầu |
| `max_devices_per_student`, `max_accounts_per_device`, `allow_teacher_unlock` | Không có (cố định 1–1; giáo viên luôn mở khóa được) | Mâu thuẫn với unique index 1–1; web cá nhân chỉ có giáo viên chủ lớp |
| Phân quyền quản trị viên | Mỗi giáo viên chỉ thấy học sinh các lớp mình sở hữu | Web chỉ có 2 tài khoản giáo viên chủ sở hữu |

## Luồng đăng nhập
1. Trình duyệt tạo UUID ngẫu nhiên, lưu IndexedDB (+ bản sao localStorage), gửi kèm khi đăng nhập.
2. Server kiểm tra mật khẩu như cũ; nếu lớp bật kiểm soát → băm HMAC mã thiết bị → gọi
   `exam_device_login` (một giao dịch, khóa `pg_advisory_xact_lock` theo học sinh và thiết bị):
   - đúng thiết bị đã liên kết → tạo phiên;
   - thiết bị thuộc tài khoản khác còn khóa → từ chối;
   - tài khoản ở thiết bị khác còn khóa → từ chối;
   - cần duyệt → tạo yêu cầu chờ duyệt, từ chối;
   - còn lại (chưa liên kết / hết khóa) → chuyển liên kết, xóa phiên cũ, tạo phiên mới, khóa lại từ đầu.
3. Đăng xuất chỉ xóa phiên, không gỡ liên kết, không mất khóa.

## Báo cáo kiểm thử (Postgres 16 cục bộ, chạy chính file SQL)
| # | Kịch bản | Kết quả |
|---|---|---|
| 1 | Đăng nhập lần đầu trên điện thoại | Liên kết, khóa 24 giờ — **đạt** |
| 2 | Cùng tài khoản trên thiết bị thứ hai | Từ chối `account_elsewhere` — **đạt** |
| 3 | Tài khoản khác trên thiết bị thứ nhất | Từ chối `device_taken` — **đạt** |
| 4 | Đăng xuất rồi đăng nhập lại máy cũ | Vào được, giữ nguyên thời điểm hết khóa — **đạt** |
| 5 | Hết khóa và chuyển thiết bị | Chuyển được, phiên ở máy cũ bị xóa; máy cũ nhận tài khoản khác được — **đạt** |
| 6 | Giáo viên mở khóa thủ công | Phiên bị xóa ngay, học sinh đăng nhập máy mới được — **đạt** |
| 7 | Xóa dữ liệu trình duyệt | Thành "thiết bị mới" → bị chặn như kịch bản 2 (xem Giới hạn) — **đúng thiết kế** |
| 8 | Dùng trình duyệt khác | Như kịch bản 7 — **đúng thiết kế** |
| 9 | 30 tài khoản đăng nhập **đồng thời** trên cùng thiết bị | Đúng 1 vào được, 29 bị từ chối, 1 liên kết — **đạt** |
| 10 | Một tài khoản đăng nhập **đồng thời** trên 20 thiết bị | Đúng 1 vào được, 1 liên kết, 1 phiên, không deadlock — **đạt** |
| 11 | Gọi API trực tiếp khi không có quyền | Hàm `exam_device_*` và bảng chỉ cấp cho service_role; API học sinh cần phiên hợp lệ, phiên chỉ được tạo bởi hàm sau khi qua kiểm tra — **đạt (theo thiết kế, cần thử lại trên Supabase thật)** |
| 12 | Thu hồi thiết bị khi học sinh đang dùng | Phiên bị xóa ngay; màn hình học sinh báo hết phiên ở lần gọi kế tiếp (bài thi gửi nhịp vài giây/lần); thiết bị bị chặn — **đạt** |
| – | Chờ duyệt → giáo viên xác nhận | Lần đầu từ chối `not_approved`, sau khi duyệt vào được — **đạt** |
| – | Áp dụng / rollback / áp dụng lại SQL | **đạt** |

Ngoài ra: 12 test đơn vị mới (`src/lib/exam/device.test.ts`), toàn bộ 677 test cũ vẫn đạt; `tsc`, `eslint`, `vite build` đạt.

**Chưa thử được ở đây** (cần môi trường Supabase thật sau khi áp dụng SQL): gọi `rpc` qua PostgREST,
giao diện trang Quản lý thiết bị với dữ liệu thật, đăng nhập trên điện thoại thật.

## Giới hạn nhận diện thiết bị trên trình duyệt
1. "Thiết bị" = **một hồ sơ trình duyệt trên một máy**, không phải phần cứng. Trình duyệt khác, tab ẩn
   danh, xóa dữ liệu trang web, cài lại trình duyệt/máy → mã mới.
2. Hệ quả chiều **tài khoản → thiết bị**: vẫn chắc chắn (server biết tài khoản), nhưng học sinh tự đổi
   trình duyệt sẽ tự khóa mình đến khi hết khóa hoặc giáo viên mở khóa.
3. Hệ quả chiều **thiết bị → tài khoản**: **không tuyệt đối** — một máy dùng hai trình duyệt có thể đăng
   nhập hai tài khoản khác nhau. Không có cách nào trên web để chặn chắc chắn việc này.
4. Ẩn danh: IndexedDB bị xóa khi đóng cửa sổ → mỗi lần là thiết bị mới.
5. Safari (iOS) có thể xóa dữ liệu trang web không được mở trong 7 ngày; web đã xin
   `navigator.storage.persist()` nhưng trình duyệt có thể từ chối.
6. Tên thiết bị chỉ suy ra từ user agent ("Android SM-A536E · Chrome", "iPhone · Safari"); nhiều máy
   cùng loại trông giống nhau; Chrome mới che bớt tên máy Android.
7. Không dùng IP, không dùng fingerprint để chặn.
8. Máy dùng chung (phòng máy, anh chị em): quy tắc 1–1 sẽ chặn — tắt kiểm soát cho lớp/đợt đó hoặc mở khóa.
