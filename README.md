# Web quản lý kho sơn

## Mở nhanh
- Mở file [index.html](./index.html) trực tiếp bằng trình duyệt.
- Hoặc chạy bằng web server tĩnh để tải nhanh hơn.

## Nguồn dữ liệu
Dashboard đọc trực tiếp từ Google Sheet:
- `gid=0` (nhập kho)
- `gid=1647974832` (tồn kho)
- `gid=1908215423` (giao dịch)

## Chức năng chính
- Chuẩn hóa dữ liệu số, ngày, nhóm vật tư từ 3 sheet.
- Tách nhóm quản lý theo quy tắc:
  - **Sơn**: 11000, 11001, 11020
  - **VLH**: 11013, 11012, 11010
  - **Khí**: 11011, 23000
- KPI tổng hợp: nhập, tồn, giao dịch, số vật tư, số dự án, dòng lỗi.
- 6 biểu đồ chi tiết bằng ECharts, gồm ba biểu đồ tồn kho theo nhóm quản lý.
- Biểu đồ tồn kho tách thành ba khu Sơn, VLH và Khí với tám nhóm vật tư; mỗi nhóm có thanh số lượng riêng cho từng đơn vị theo bộ lọc hiện tại. Chọn thanh hoặc danh sách để xem chi tiết; lượng tồn chi tiết được gộp theo mã và đơn vị, không cộng các đơn vị khác nhau. Dòng thiếu đơn vị được hiển thị riêng.
- Trong bảng chi tiết tồn kho, số lượng có đơn vị tấn được hiển thị bằng kg; dữ liệu gốc và các đơn vị khác không thay đổi.
- Bảng dữ liệu chuẩn hóa có lọc theo ngày, nhóm, từ khóa.
- Sidebar chuyển giữa các trang Tổng quan, Tồn kho, Nhập–xuất, Dự án, So sánh kỳ và Dữ liệu chi tiết; địa chỉ `#...` lưu trang đang xem. Bộ lọc chung và lọc nhanh Sơn/VLH/Khí vẫn được giữ khi chuyển trang.
- Tồn kho là ảnh chụp hiện tại, không lọc theo ngày. Một số tổng và biểu đồ có thể cộng các đơn vị tính khác nhau, không nên coi là tổng vật lý có cùng đơn vị.
- Biểu đồ nhập–xuất theo tháng dùng sheet `gid=0` và ngày chứng từ: số lượng dương là nhập, số âm là xuất (hiển thị trị tuyệt đối); loại các dòng có diễn giải chuyển tồn hoặc chuyển batch. Chọn loại vật tư theo mã nhóm, sau đó chọn đơn vị; khi lựa chọn không còn dữ liệu, biểu đồ tự chọn loại hoặc đơn vị có sẵn. Các dòng không có ngày hoặc đơn vị không được tính. VLH có đơn vị kg được quy đổi sang tấn.
- Biểu đồ tiêu thụ theo dự án và mã vật tư ước tính bằng tổng trị tuyệt đối của các dòng xuất âm trong `gid=0`, không trừ các dòng nhập hoặc trả lại; không tính chuyển tồn, chuyển batch hoặc dòng thiếu dự án, ngày, đơn vị. Lọc dự án, vật tư và một đơn vị để không cộng các đơn vị khác nhau; áp dụng bộ lọc chung. VLH có đơn vị kg được quy đổi sang tấn. Đây là lượng xuất cho dự án, không phải xác nhận lượng đã thực sự sử dụng.
- Trang So sánh dùng hai kỳ do người xem chọn: ngày, tháng, hai tháng bất kỳ khác nhau trong mỗi kỳ, hoặc quý và năm. Hai kỳ có thể trùng nhau. So sánh tổng nhập, xuất và xuất theo dự án theo một loại vật tư và một đơn vị; có thể chọn một mã vật tư hoặc toàn bộ mã trong loại đó. Chỉ dùng dòng `gid=0` có ngày và đơn vị, không tính chuyển tồn/chuyển batch; xuất là trị tuyệt đối các dòng âm, không trừ nhập/trả lại. Dòng thiếu dự án vẫn tính vào tổng xuất nhưng không tính vào biểu đồ dự án và được đếm riêng. Bộ lọc ngày chung không áp dụng cho So sánh; bộ lọc nhóm và tìm kiếm vẫn áp dụng. Không so sánh tồn kho quá khứ vì nguồn chỉ có tồn hiện tại.
- Các trang có bảng số liệu phân trang: Tổng quan tóm tắt tồn tám nhóm theo từng đơn vị; Tồn kho liệt kê mã vật tư, tấn hiển thị bằng kg; Nhập–xuất chi tiết theo tháng và mã trong loại/đơn vị đang chọn; Dự án có bảng lượng xuất theo lựa chọn của biểu đồ và ô tìm trong bảng. Các bảng dùng bộ lọc chung; tồn kho không lọc ngày.
- Bảng đối chiếu hiển thị kỳ A, kỳ B và chênh lệch B − A cho tổng nhập, xuất và từng dự án; phần trăm tính so với A, hiển thị `—` khi A bằng 0. Các dòng dự án không bao gồm xuất thiếu dự án.
- Hiệu ứng giao diện 2.5D: các mặt thẻ có chiều sâu, hover và số KPI đếm mượt.
