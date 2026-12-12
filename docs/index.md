# WebNote

- [Cài đặt và sử dụng](../README.md) hướng dẫn triển khai Coolify, chạy cục bộ và sao lưu.
- [Lưu trữ cá nhân](research/storage.md) mô tả cách giữ dữ liệu và giới hạn một tiến trình ghi.
- [Kiểm tra chức năng](plan/done/webnote.md) liệt kê phạm vi kiểm tra bản đầu tiên.
- [Thay đổi](../CHANGELOG.md) ghi lại các chức năng theo phiên bản.

## Giao diện

[Trang chính](../public/index.html) dùng chung một [bộ kiểu hiển thị](../public/style.css). Các biến màu, khoảng cách và cỡ chữ nằm trong `:root`. Nhóm `.primary`, `.outline`, `.danger` phân biệt thao tác chính, phụ và xóa. Nhóm `.field` ghép ô nhập với biểu tượng. Nhóm `.badge` dùng cho biểu tượng văn bản, ảnh và file khác. Mỗi dòng trong danh sách sử dụng cùng mẫu `#row` trong trang chính.
