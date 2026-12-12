# WebNote

Kho ghi chú và file riêng cho một tài khoản. Dùng trình duyệt trên nhiều máy để chuyển dữ liệu qua cùng một máy chủ. Ứng dụng dùng Node.js 22, không có gói npm bên ngoài.

## Đưa lên Coolify

1. Đưa mã nguồn lên một kho Git mà Coolify đọc được. Thư mục gốc cần chứa `Dockerfile` để đóng gói ứng dụng, `package.json` để khai báo Node.js, `server.js` để khởi động, `lib/` cho máy chủ và `public/` cho giao diện. Giữ `.dockerignore` và `.gitignore` để loại dữ liệu cá nhân khỏi bản dựng và Git.
2. Trỏ tên miền về máy chủ Coolify. Trong dự án và môi trường đích, chọn **+ New**, kết nối kho Git, chọn nhánh và chọn **Dockerfile** trong **Build Pack**. Nếu mã nguồn ở gốc kho, đặt **Base Directory** là `/` và **Dockerfile Location** là `/Dockerfile`. Cần dùng nguồn Git vì bản dựng sao chép các file ứng dụng.
3. Trong **General**, đặt **Ports Exposes** là `3000`, nhập tên miền HTTPS, ví dụ `https://note.example.com`. Để trống **Port Mappings**. Cookie đăng nhập trong container yêu cầu HTTPS.
4. Trong **Advanced → Container naming**, chọn **Consistent name (no rolling updates)**. Nếu phiên bản Coolify chỉ có **Custom Container Name**, đặt tên cố định và duy nhất, ví dụ `webnote-personal`. Chạy **một container** với vùng dữ liệu này. Khi cập nhật sẽ có vài giây gián đoạn. Hai tiến trình ghi chung danh sách JSON có thể làm mất thay đổi.
5. Trong **Environment Variables**, thêm `SETUP_CODE` là một chuỗi ngẫu nhiên riêng, ví dụ mã dài 32 ký tự do trình quản lý mật khẩu tạo. Chỉ cho phép dùng khi chạy container (**Runtime**), tắt dùng khi dựng (**Build time**). Không ghi mã vào Git. Có thể thêm `MAX_FILE_MB` nếu cần điều chỉnh giới hạn của từng file, mặc định 100 MiB, tối thiểu 2.
6. **Trước lần Deploy đầu tiên**, vào **Persistent Storage → Add → Volume Mount**. Đặt tên volume là `webnote-data`, để trống **Source Path**, đặt **Destination Path** là `/data`. Lưu lại. Nếu dùng thư mục có sẵn trên máy chủ, tài khoản chạy container với UID 1000 phải có quyền đọc và ghi trong đó.
7. Chọn **Deploy**. Khi ứng dụng chạy, mở tên miền qua HTTPS. Nhập tên đăng nhập, mật khẩu từ 8 đến 256 ký tự và mã đã đặt ở bước 5. Sau khi tạo tài khoản, những máy còn lại chỉ cần tên đăng nhập và mật khẩu.
8. Lưu một ghi chú thử trên máy A. Từ máy B, đăng nhập rồi mở ghi chú và tải thử một file. Khi đã xác nhận tài khoản được tạo, có thể xóa biến `SETUP_CODE` và **Redeploy** với volume cũ. Đăng nhập lại và kiểm tra ghi chú. Nếu ứng dụng yêu cầu tạo tài khoản lại, hãy kiểm tra volume cũ trước khi nhập bất kỳ dữ liệu nào.

### Vận hành

- **Dữ liệu** nằm trong `/data`. File `account.json` chứa tên đăng nhập, salt và giá trị băm scrypt của mật khẩu. File `index.json` lưu tên và phiên bản hiện tại, còn `files/` chứa nội dung gốc theo mã phiên bản. Nội dung file không được mã hóa trên ổ đĩa.
- **Sao lưu** cả volume khi ngừng ghi, giữ bản sao ngoài máy chủ. Muốn khôi phục, dừng ứng dụng, phục hồi toàn bộ volume vào cùng đường dẫn rồi chạy lại. Volume giữ dữ liệu qua các lần thay container nhưng không cứu được file đã xóa.
- **Đăng nhập** hết hạn sau 7 ngày hoặc khi tiến trình khởi động lại. Tài khoản và file vẫn còn trên volume. Đăng xuất khi dùng máy chung.
- **Kiểm tra tình trạng** bằng đường dẫn `/health` trên tên miền. Khi ứng dụng truy cập được vùng lưu trữ, kết quả là `{"ready":true}`. Dockerfile đã khai báo kiểm tra này. Nếu container dừng lúc khởi động, kiểm tra log, biến thiết lập lần đầu và quyền ghi vào volume.
- **Lỗi tải lên 413** có thể đến từ giới hạn mỗi file của WebNote hoặc giới hạn dung lượng của proxy phía trước. Kiểm tra cả hai nếu cần chuyển file lớn.

Tài liệu Coolify về [dựng từ Git bằng Dockerfile](https://coolify.io/docs/applications/builds/dockerfile), [biến môi trường](https://coolify.io/docs/applications/configuration/environment-variables), [gắn volume](https://coolify.io/docs/applications/configuration/persistent-storage) và [cập nhật lần lượt từng container](https://coolify.io/docs/applications/deployments/rolling-updates).

## Sử dụng

- **Dán văn bản** vào khung soạn, đặt tên tùy ý rồi nhấn **Lưu**, `Ctrl+S` hoặc `Cmd+S`. Trên điện thoại, chọn **Ghi chú mới** trước. Bỏ trống tên để tự tạo file .txt theo thời gian.
- **Chuyển file** bằng cách thả một hoặc nhiều file vào trang hoặc nhấn **Tải lên**. Các file trùng tên được giữ riêng. Danh sách mới nhất nằm trên cùng và tự cập nhật mỗi 3 giây khi đang xem trang.
- **Lấy nội dung** bằng nút sao chép ở từng dòng hoặc mở file để chỉnh sửa. Nút sao chép trong khung soạn lấy cả phần đang sửa. Văn bản UTF-8 đến 2 MiB có thể sửa trực tiếp. Các file khác có thể tải về nguyên dạng.
- **Tránh ghi đè** khi sửa ở hai máy. Chọn **Lưu bản riêng** để giữ nội dung đang soạn hoặc **Mở bản mới** để xem bản đã lưu trên máy chủ. Các thay đổi chưa lưu chỉ tồn tại trong tab hiện tại.

## Chạy thử trên máy cá nhân

Dùng PowerShell từ thư mục dự án với Node.js 22 trở lên. Lệnh dưới tạo một mã ngẫu nhiên cho lần đầu và in mã trong cửa sổ hiện tại. Giữ riêng mã này.

````powershell
$env:SETUP_CODE = [guid]::NewGuid().ToString('N')
Write-Output $env:SETUP_CODE
npm start
````

Mở [WebNote trên máy này](http://127.0.0.1:3000). Bản chạy trực tiếp chỉ lắng nghe trên máy hiện tại, lưu dữ liệu trong thư mục `data/` và không cần mã thiết lập sau khi đã có tài khoản. Nhấn `Ctrl+C` để dừng. Chạy `npm test` để kiểm tra luồng đăng nhập, ghi đồng thời và chuyển file với dữ liệu tạm.

[Xem tài liệu dự án](docs/index.md) để tra cứu cách lưu dữ liệu và cấu trúc giao diện.
