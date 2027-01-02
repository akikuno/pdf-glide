# PDF Glide for Paseo

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文（台灣）](README.zh-TW.md) | [한국어](README.ko.md) | [Tiếng Việt](README.vi.md)

Bảng xem tệp chuyên dụng cho PDF trong [Paseo](https://github.com/getpaseo/paseo). Đọc PDF trực tiếp trong không gian làm việc của tác nhân AI, với tính năng tìm kiếm toàn văn, cuộn liên tục và chế độ đọc toàn màn hình trong ứng dụng.

![Tìm kiếm toàn văn](docs/desktop-preview.png)

| Đánh dấu | Mục lục và hình thu nhỏ |
| --- | --- |
| ![Đánh dấu](docs/mobile-preview.png) | ![Mục lục và hình thu nhỏ](docs/navigation.png) |

## Tính năng

- Tìm kiếm trên mọi trang PDF, không phân biệt chữ hoa và chữ thường, kể cả cụm từ chứa khoảng trắng hoặc ngắt dòng. Hiển thị số kết quả, phần được tô sáng, số trang và đoạn trích; di chuyển giữa các kết quả.
- Cuộn dọc liên tục giữa các trang, chuyển đến trang chỉ định, hiển thị vừa chiều rộng, thu phóng (50–200%) và dùng chung thanh cuộn ngang khi phóng to.
- Tải mục lục tài liệu (dấu trang PDF), hình thu nhỏ của trang và văn bản có thể chọn hoặc sao chép khi cần.
- Hiển thị vừa cả trang, xoay theo bước 90°, khôi phục vị trí đọc, mức thu phóng, góc xoay và vị trí cuộn ngang khi tải lại.
- Bật hoặc tắt chế độ toàn màn hình trong Paseo bằng một nút; thoát bằng phím Esc trên máy tính/web hoặc thao tác quay lại trên Android.
- Ưu tiên kết xuất các trang đang hiển thị, tải trước các trang lân cận, lưu ảnh đã kết xuất trong bộ nhớ đệm có giới hạn dung lượng và tải lại khi PDF thay đổi.
- Giao diện React Native thích ứng với máy tính, web, iPhone và Android; không cần công cụ chuyển đổi Office hay lệnh PDF bên ngoài.

## Cài đặt

Yêu cầu Paseo 0.13.0 trở lên và Node.js 22 trở lên cùng npm trên máy chủ chạy daemon. Nên cập nhật Paseo, daemon và ứng dụng di động lên phiên bản mới nhất. Cần kết nối Internet trong lần cài đặt đầu tiên.

Bật plugin trong Settings → Plugins của Paseo, dán URL sau vào **Plugin source**, rồi chọn **Install plugin**:

`https://github.com/akikuno/pdf-glide.git`

Hoặc chạy lệnh sau trên máy chủ chạy daemon:

```sh
paseo plugin install https://github.com/akikuno/pdf-glide.git
```

Paseo tự động cài đặt các gói phụ thuộc đã được cố định phiên bản. Để cập nhật plugin đã cài đặt, chạy:

```sh
paseo plugin update paseo-pdf-reader
```

ID nội bộ vẫn là `paseo-pdf-reader` để bảo đảm khả năng tương thích. Số phiên bản xuất hiện ở đầu mô tả plugin. Khi cài trực tiếp từ Git, trường Version hiển thị chính xác mã commit Git. Biểu tượng PNG tùy chỉnh được dùng cho danh sách plugin trong registry; hiện các bản cài từ Git chưa có trong danh sách hiển thị chữ cái đầu ở thanh tiêu đề Paseo.

### Cài đặt cục bộ trên Windows (tùy chọn, PowerShell)

1. Giải nén tệp ZIP vào một thư mục cố định.
2. Mở PowerShell, chuyển đến thư mục đó và chạy:

```powershell
cd "C:\Users\<username>\Documents\pdf-glide"
npm ci --omit=dev --ignore-scripts
paseo plugin install (Get-Location).Path
paseo plugin ls
```

Hãy bật plugin trong Settings → Plugins. Giữ lại thư mục mã nguồn sau khi cài đặt; cài lại hoặc dùng Reload sau khi cập nhật. Nếu không có lệnh `paseo`, hãy dùng CLI đã cài bằng npm hoặc cài các gói phụ thuộc như trên, sau đó nhập đường dẫn tuyệt đối của thư mục vào Plugin source và chọn Install plugin.

## Cách sử dụng

Mở một tệp PDF trong Files. Nếu có nhiều plugin xử lý PDF, chọn Open with → PDF Glide. Có thể đặt làm trình xem mặc định trong Settings → Files.

Không cần cài plugin riêng trên iPhone và Android. Kết nối ứng dụng di động với máy chủ chạy daemon đã cài PDF Glide, rồi mở PDF trong Files.

| Nút điều khiển | Chức năng |
| --- | --- |
| Kính lúp / Search | Nhập từ khóa để tìm trong toàn bộ tài liệu. Số kết quả tăng lên trong quá trình tìm kiếm. |
| ‹ / › | Kết quả trước / tiếp theo |
| 🖨 / Ctrl+P / Cmd+P | In PDF gốc trên máy tính hoặc web. Trên màn hình hẹp, mở ». Nếu hộp thoại in không hiện, chọn Save PDF. Không bao gồm phần tô sáng trong trình xem. |
| Số trang | Nhập số trang rồi nhấn Enter hoặc chạm bên ngoài ô nhập. Trên màn hình rộng, dùng mũi tên lên và xuống để chuyển đến trang trước hoặc sau. |
| Trình đơn thu phóng | Chọn Fit page to width (vừa chiều rộng), Fit whole page (vừa cả trang) hoặc mức thu phóng từ 50% đến 200%. |
| − / + | Thu phóng; khi phóng to, dùng thanh cuộn ngang chung ở phía dưới. |
| » → Reload PDF | Tải lại và giữ nguyên vị trí đọc |
| ⛶ / Exit | Bật / tắt chế độ toàn màn hình trong ứng dụng |
| » | Mở Contents (mục lục), Page thumbnails (hình thu nhỏ), Read page text (chọn/sao chép) và các công cụ không đủ chỗ trên thanh công cụ. |

Chế độ toàn màn hình chỉ hoạt động bên trong Paseo; không ẩn thanh tác vụ của hệ điều hành hay khung giao diện trình duyệt.

## Lịch sử phiên bản

- v0.6.3: Cập nhật thư viện bao bọc PDFium lên 3.0.1 và bổ sung các thông báo giấy phép của PDFium cùng những thành phần nhúng. Bổ sung thông báo bản quyền và giấy phép của dự án nguồn paseo-file-viewer (DBHQ Consulting Ltd) và jpeg-js. Tính năng đọc và giao diện không thay đổi.
- v0.6.2: Thống nhất nút bật/tắt toàn màn hình ở đầu bên phải của thanh công cụ trong bố cục nhỏ gọn; nút thoát vẫn căn phải khi các nhóm điều khiển xuống dòng. Không thay đổi vị trí trên máy tính hay cách xử lý thanh trạng thái Android.
- v0.6.1: Thêm khoảng trống an toàn phía trên để tránh chồng lên thanh trạng thái Android khi toàn màn hình; chuyển Exit xuống hàng thứ hai trong bố cục nhỏ gọn.
- v0.6.0: Thêm chế độ toàn màn hình trong ứng dụng. Giữ kết quả tìm kiếm, mức thu phóng, vị trí đọc và bộ nhớ đệm trang hiện có khi chuyển đổi.
- v0.5.0: Tăng tốc mã hóa PNG không mất dữ liệu và giảm cấp phát bộ nhớ cho ảnh trung gian; không thay đổi chất lượng JPEG, độ phân giải kết xuất hay phương thức nén PNG.
- v0.4.0: Cải thiện cuộn, bộ nhớ đệm, tải lại PDF đã thay đổi, cuộn ngang đến kết quả tìm kiếm, số trang, tọa độ tô sáng và tình trạng thanh công cụ bị cắt; thêm hỗ trợ phông chữ tiếng Nhật không được nhúng.

## Phát triển và kiểm thử

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

Các bài kiểm thử kết xuất PDF tổng hợp bằng PDFium và kiểm tra đầu ra PNG/JPEG, văn bản, tọa độ tìm kiếm, bộ nhớ đệm, kích thước sau khi xoay/cắt trang và tài liệu giấy phép. Chúng không sửa đổi cài đặt Paseo hay tệp trong không gian làm việc của người dùng. Xem [kết quả kiểm thử](docs/VERIFICATION.md) (tiếng Anh). Việc kiểm thử cuối cùng trên thiết bị Windows, iPhone và Android thực tế vẫn chưa hoàn tất; hãy xác minh trong môi trường của bạn.

## Bảo mật và giới hạn

- PDF được xử lý bởi luồng xử lý PDFium WebAssembly bên trong daemon, không gửi đến dịch vụ chuyển đổi bên ngoài. Ảnh trang và kết quả tìm kiếm được truyền đến ứng dụng khách qua kết nối sẵn có của Paseo.
- Phiên bản các gói phụ thuộc npm được cố định bằng tệp khóa; các script vòng đời npm bị vô hiệu hóa trong quá trình cài đặt.
- Chỉ truy cập PDF bên trong không gian làm việc; kiểm tra realpath từ chối các đường dẫn và liên kết tượng trưng trỏ ra ngoài không gian làm việc. Plugin Paseo chạy như mã đáng tin cậy với quyền của daemon.
- Giới hạn mỗi PDF: 64 MiB và 3.000 trang. Kích thước kết xuất và số yêu cầu đồng thời cũng bị giới hạn; không hỗ trợ các trang có kích thước quá bất thường.
- Tìm kiếm dựa trên lớp văn bản của PDF, không có OCR. Không thể tìm kiếm PDF quét chỉ gồm ảnh; không hỗ trợ mở PDF mã hóa hoặc được bảo vệ bằng mật khẩu.
- Mỗi lượt tìm kiếm quét toàn bộ các trang và đếm tất cả kết quả, nhưng chỉ 3.000 kết quả đầu tiên có thể hiển thị, điều hướng và tô sáng. Thứ tự văn bản và ánh xạ ký tự bên trong PDF có thể ảnh hưởng đến kết quả; vị trí tô sáng có thể sai lệch trong một số PDF đặc biệt.
- Một số PDF không nhúng phông chữ tiếng Nhật sử dụng phông chữ có sẵn trên máy chủ daemon (ví dụ: MS Gothic, Yu Gothic, Meiryo, Noto Sans CJK). Không tải thêm phông chữ; văn bản vẫn có thể không hiển thị nếu thiếu phông chữ hoặc thông tin phông chữ chỉ nằm trong đối tượng nén.
- Mục lục chỉ xuất hiện khi PDF có dấu trang nhúng. Nhấn giữ rồi kéo ngang hoặc qua nhiều dòng trên cùng trang, rồi kéo hai đầu để điều chỉnh vùng chọn để sao chép hoặc tô sáng. Không hỗ trợ tương tác với liên kết, OCR hay chỉnh sửa chú thích; có thể chọn và sao chép văn bản trang hiện tại trong bảng Text. Vị trí đọc được lưu trong ứng dụng khách và trạng thái tab Paseo, không sửa đổi tệp PDF.
- Các trang có nhiều ảnh có thể dùng JPEG để giảm dung lượng truyền tải, dẫn đến giảm chất lượng một số chi tiết. Tách hai ngón tay để phóng to hoặc chụm lại để thu nhỏ.

## Giấy phép

PDF Glide được cấp phép theo MIT. Luồng xử lý PDFium và một phần logic xác định đường dẫn trong không gian làm việc được phát triển từ [nkwib/paseo-doc-viewer](https://github.com/nkwib/paseo-doc-viewer) (MIT); mã nguồn thượng nguồn của logic đường dẫn còn có [DBHQ paseo-file-viewer](https://github.com/dbhq-uk/paseo-file-viewer) (MIT).

Xem [LICENSE](LICENSE), [NOTICE](NOTICE) và [giấy phép của bên thứ ba](third-party-licenses/). PDFium cùng các thành phần nhúng, jpeg-js và pngjs vẫn áp dụng giấy phép riêng. Khi phân phối bản đã biên dịch hoặc đóng gói, hãy kèm theo các thông báo bản quyền và giấy phép tương ứng.
