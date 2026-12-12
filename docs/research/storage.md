# Lưu trữ cá nhân

Status: amended 2026-12-12

- **Start time** 2026-12-12 09:37 UTC+7
- **Initial purpose** Chuyển văn bản và file giữa các thiết bị của một người, triển khai trên một máy chủ Coolify.
- **Strategy** Đưa tài khoản, danh sách và nội dung vào cùng volume. Dùng tên định danh do máy chủ cấp để hai file trùng tên cùng tồn tại. Khi sửa, ghi dữ liệu mới trước rồi thay danh sách bằng thao tác đổi tên.
- **Checklist** Kiểm tra thiết lập một lần, yêu cầu đăng nhập, hai máy sửa cùng phiên bản, thay container và đọc lại nội dung.
- **Result** Bản lưu cũ bị từ chối nếu máy khác đã cập nhật file. Hai container chạy lần lượt đọc được cùng tài khoản, ghi chú UTF-8 và file nhị phân 4 MiB. Mỗi tiến trình giữ danh sách riêng trong bộ nhớ, nên hai tiến trình ghi cùng lúc có thể làm mất mục mới.
  - **Verification** Bộ [kiểm thử máy chủ](../../test/webnote.test.js) kiểm tra truy cập, lưu đồng thời và đọc qua lần khởi động lại. Docker được thử trên Ubuntu với volume tạm. Chưa chạy trên máy chủ Coolify đích.
  - **Corroborating links** [Coolify mô tả khi hai container chạy chồng nhau](https://coolify.io/docs/applications/deployments/rolling-updates), [vùng dữ liệu bền vững](https://coolify.io/docs/applications/configuration/persistent-storage), [OWASP về băm mật khẩu](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- **Decision** Chạy một tiến trình với volume riêng theo [hướng dẫn triển khai](../../README.md). JSON đủ cho một tài khoản, tránh vận hành cơ sở dữ liệu riêng. Xem lại nếu cần nhiều bản chạy đồng thời hoặc nhiều tài khoản.
  - **Phạm vi ước tính** Một chủ tài khoản. Người có địa chỉ web có thể thử tạo tài khoản ban đầu bằng giao diện để chiếm kho. Mã thiết lập chặn ở máy chủ, chỉ dùng trước khi có tài khoản.
  - **Rủi ro ước tính** Chủ tài khoản có thể vô tình ghi đè dữ liệu từ hai máy hoặc làm đầy ổ khi tải file lớn. So sánh phiên bản tại lúc lưu và giới hạn từng file trên máy chủ. Dung lượng tổng phụ thuộc ổ đĩa. Xem lại nếu có nhiều người sử dụng hoặc chuyển file lớn thường xuyên.

## Amendments

- 2026-12-12 · Phạm vi truy cập lần đầu. Khi kho trống, bất kỳ ai truy cập được trang đều có thể đặt tên và mật khẩu để trở thành chủ kho. Người quản trị nên giới hạn truy cập đến khi tạo xong tài khoản duy nhất. Nếu cần mở đăng ký trên mạng công cộng hoặc cho nhiều người sử dụng, cần xem lại cách xác định chủ kho. Cách lưu tài khoản và dữ liệu không đổi.
