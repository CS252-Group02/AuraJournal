# Week 9 — Data & Security (D07–D10)

Nguồn: [CS252 Live Tracker](https://docs.google.com/spreadsheets/d/1iYb4eu5lwMvZHcv3PpKYYjopWqEW78-Jg3qWY6Fkjo8/edit), sheet **Week 09 tasks** và **Week 09 task meanings**, đọc ngày 29/11/2026. Phạm vi là nhiệm vụ của Nghĩa, không phải toàn bộ nhiệm vụ của nhóm.

| Mã | Yêu cầu | Kết quả |
| --- | --- | --- |
| D07 | Cách ly nhật ký, AI và ảnh giữa người dùng | Bổ sung bài kiểm tra xuyên suốt hai tài khoản; dùng lại các kiểm tra chuyên biệt hiện có. |
| D08 | Migration và khôi phục backup có thể thực hiện lại | Công cụ và kiểm tra migration đã hoàn thiện. Ngày 08/12/2026 đã kiểm chứng database khôi phục có sẵn: 13 bảng khớp nguồn về nội dung và cấu trúc, cùng revision `0012`. |
| D09 | Dọn dữ liệu và ảnh khi xóa | Sửa lỗi đường dẫn ảnh cũ có thể xóa nhầm file; kiểm tra cascade, rollback, dọn lại sau lỗi và ranh giới lưu giữ dữ liệu. |
| D10 | Hiệu năng lịch/tìm kiếm và tính đúng của ngày | Đo truy vấn thật với 20.000/100.000 dòng giả lập; thêm kiểm tra mốc nửa đêm, ngày nhuận, năm mới và ngày được chọn. |

## D07: Cách ly dữ liệu

`tests/test_week9_isolation.py` tạo hai tài khoản đăng nhập bằng hai phiên trình duyệt độc lập. Mỗi người có nhật ký cùng ngày, cùng từ khóa và ảnh riêng, để phát hiện truy vấn vô tình lấy dữ liệu của cả hai.

- Danh sách, tìm kiếm, ngày được chọn, số lượng trên lịch, export và bộ nhớ ảnh chỉ chứa dữ liệu của phiên hiện tại. Truyền thêm `user_id` không đổi được chủ sở hữu.
- Dùng ID nhật ký của người khác để đọc, sửa, xóa, tạo tóm tắt, lấy ảnh, xem trạng thái hay thử lại job đều trả `404`.
- Bài kiểm tra xem trực tiếp danh sách nguồn truyền vào weekly reflection, Q&A và reflection chat: chỉ có nhật ký của đúng tài khoản.
- URL ảnh vẫn cần đăng nhập và đúng chủ sở hữu. Người chưa đăng nhập nhận `401`. Response riêng tư có `Cache-Control: no-store`.

AI trong kiểm thử là bộ giả lập; không gọi Groq/Deepgram/PixelLab thật. Kết quả chứng minh ranh giới dữ liệu của ứng dụng, không chứng nhận chất lượng câu trả lời hay chính sách lưu dữ liệu của nhà cung cấp.

<a id="d08-migration-seed-va-khoi-phuc"></a>

## D08: Migration, seed và khôi phục

Alembic chạy tuần tự từ `0001` đến **`0012`**. Không thêm migration mới cho Week 9 vì thay đổi lần này không cần đổi cấu trúc bảng. [Lịch sử migration](migrations.md) đã được cập nhật để khớp mã nguồn.

Kiểm tra tự động xác nhận schema sau migration khớp model, nâng cấp lại không tạo bản ghi mẫu trùng, dữ liệu cũ được giữ, và ràng buộc khóa/unique/default còn đúng. `scripts.setup_data` chỉ chạy khi có `TEST_DATABASE_URL`; các tài khoản seed có mật khẩu bị vô hiệu hóa, không dùng để đăng nhập UI.

### Chuẩn bị môi trường kiểm thử

Mở PowerShell tại thư mục gốc của repo. Các lệnh sau dùng thông tin kết nối trong `.env` để chọn database kiểm thử, không in mật khẩu. Database `aurajournal_test` phải tồn tại và phải khác database ứng dụng.

```powershell
$env:TEST_DATABASE_URL = @'
import os
from dotenv import load_dotenv
from sqlalchemy.engine import make_url
load_dotenv('.env')
url = make_url(os.environ['DATABASE_URL'])
assert url.database != 'aurajournal_test', 'Choose a distinct test database.'
print(url.set(database='aurajournal_test').render_as_string(hide_password=False))
'@ | .\.venv\Scripts\python.exe -

Set-Location src/backend
..\..\.venv\Scripts\python.exe -m scripts.setup_data
..\..\.venv\Scripts\python.exe -m scripts.setup_data
```

Hai lần setup phải trả cùng kết quả. Không seed vào database đang chứa nhật ký thật. Để quay lại thư mục gốc: `Set-Location ../..`.

### Khôi phục thử khi bạn sẵn sàng

1. Trong pgAdmin, tạo database **rỗng** `aurajournal_restore_verify`, cùng Owner với database nguồn. Không cấp thêm quyền `CREATEDB` cho tài khoản chạy ứng dụng chỉ để làm bước này. Database khôi phục không được kết nối với ứng dụng đang phục vụ người dùng.
2. Dừng ứng dụng/worker và mọi thay đổi schema trong lúc diễn tập. Chọn thư mục backup riêng tư, ngoài Git. Database backup chứa nội dung nhật ký, thông tin tài khoản và phiên đăng nhập; không gửi lên PR.
3. Từ `src/backend`, chạy lệnh dưới đây. Đổi đường dẫn PostgreSQL nếu máy cài ở chỗ khác. Công cụ đọc `DATABASE_URL` từ `.env`, dùng cùng máy chủ/tài khoản và chỉ thay tên database đích.

```powershell
..\..\.venv\Scripts\python.exe -m scripts.verify_database_recovery `
  --target-database aurajournal_restore_verify `
  --pg-bin "E:\Program Files\PostgreSQL\bin" `
  --output-dir "$env:LOCALAPPDATA\AuraJournal\private-backups"
```

Công cụ thực hiện lần lượt:

1. Từ chối nguồn và đích cùng tên, database đích có bảng/dữ liệu/hàm/extension, hoặc một lần diễn tập khác đang dùng đích.
2. Mở snapshot nhất quán trên nguồn; tính số dòng và SHA-256 nội dung theo từng bảng, ghi nhận columns/defaults, PK/FK/unique/check/index và phiên bản Alembic.
3. Chạy `pg_dump` định dạng custom với cùng snapshot, rồi `pg_restore` trong một transaction vào đích. Không có thao tác tự xóa database hoặc ghi đè dữ liệu đang có.
4. So sánh dữ liệu và cấu trúc sau khôi phục. Chỉ ghi `verified: true` khi chúng trùng nhau; tạo file `.dump` và `.verification.json` cạnh nhau.

Nếu đích chưa được tạo: tạo bằng pgAdmin. Nếu báo đích không rỗng: dùng database rỗng khác; công cụ không tự dọn đích. Nếu restore thất bại: kiểm tra phiên bản công cụ PostgreSQL, quyền, kết nối và dung lượng; nội dung lỗi SQL có thể chứa nhật ký nên không được in ra màn hình. Nếu kiểm chứng khác nhau: giữ đích cách ly để điều tra, không cho ứng dụng sử dụng.

Sau khi chạy thành công, database đích được giữ lại để kiểm tra. Để chạy lần tiếp theo, tạo một đích rỗng mới. Có thể dùng `--source-env TEST_DATABASE_URL` để diễn tập trên dữ liệu mẫu trước khi áp dụng cho dữ liệu thật.

Phạm vi hiện tại là **các bảng trong schema `public` của AuraJournal**; không sao lưu role/grant của máy chủ hoặc file ảnh. Giữ bản sao thư mục ảnh riêng cùng thời điểm khi ứng dụng đã dừng, bảo vệ quyền truy cập, và khôi phục role/grant riêng theo môi trường. Trước khi mở lại dịch vụ sau disaster recovery, áp dụng lại các yêu cầu xóa tài khoản sau mốc backup, kiểm tra phiên đăng nhập và dọn ảnh không còn tham chiếu. Xem [quy trình vận hành](../data-and-security-overview.md) để biết giới hạn backup/retention.

**Bằng chứng local:** ngày 29/11/2026 đã tạo và đọc được archive trước nâng cấp, nâng database ứng dụng `0008 → 0012`, giữ nguyên 5 nhật ký. Ngày 08/12/2026, database `aurajournal_restore_verify` đã có dữ liệu. Kiểm tra chỉ đọc xác nhận cả 13 bảng khớp nguồn: số dòng, SHA-256 nội dung, columns/defaults, PK/FK/unique/check/index và revision `0012`; đủ 5 nhật ký. [Báo cáo kiểm chứng](week-09-recovery-verification.json) không chứa nội dung nhật ký, mật khẩu hay giá trị hash của dữ liệu.

Lần kiểm tra này không chạy lại `pg_restore` vào đích đã có dữ liệu và không xác nhận nguồn gốc archive trước đó. Kết quả xác nhận trạng thái database khôi phục hiện có. Các bảng AI/media/chat hiện rỗng, nên chưa chứng minh recovery với dữ liệu liên quan đã được điền; file ảnh và role/grant ngoài phạm vi. Khi diễn tập lại toàn bộ lệnh, dùng database rỗng mới.

PostgreSQL có thể biểu diễn lại CHECK chứa mảng trạng thái varchar khi dump/restore dù ý nghĩa không đổi. Công cụ chuẩn hóa đúng mẫu cast tương đương này trước khi so sánh. Kiểm tra bổ sung xác nhận thay đổi giá trị trạng thái hợp lệ vẫn bị phát hiện, và chuỗi được trích dẫn/cast không liên quan không bị sửa.

## D09: Xóa và dọn dữ liệu

Lỗi đã tái hiện: một `journal_images.image_url` cũ trỏ nhầm tới file của người khác. Trước bản sửa, PATCH nội dung hoặc DELETE nhật ký có thể xóa file đó. Bản sửa dùng cùng kiểm tra quyền sở hữu ảnh như endpoint xóa tài khoản: key phải đúng `pixel-art/{entry_id}/{image_id}.png` trước khi được xóa. Metadata sai vẫn được loại bỏ, nhưng file của nhật ký khác được giữ.

| Thao tác | Dữ liệu bị xóa/thay đổi | Dữ liệu được giữ |
| --- | --- | --- |
| Sửa nội dung | Xóa AI summary/question và metadata ảnh cũ; tăng phiên bản nội dung, vô hiệu hóa job cũ; xóa file hợp lệ sau commit | Ngày viết và các snapshot hội thoại/weekly đã lưu |
| Chỉ sửa ngày | Chuyển nhật ký sang ngày mới; nguồn trích dẫn cũ không còn hợp lệ khi đọc | Nội dung và ảnh |
| Xóa nhật ký | Entry, mood, metadata ảnh, job và liên kết trích dẫn qua FK cascade; file hợp lệ xóa sau commit | Nội dung weekly reflection/chat đã lưu như lịch sử độc lập |
| Xóa tài khoản | Nhật ký cùng dữ liệu liên quan, weekly reflection, chat/message/source, phiên đăng nhập, login attempts của email; ảnh thuộc tài khoản | Tài khoản và ảnh của người khác |

Xóa một nhật ký không phải yêu cầu xóa mọi bản tóm tắt từng nhắc đến nhật ký đó. Đây là quy tắc snapshot hiện có của dự án, được giữ và kiểm tra rõ. Nếu muốn xóa toàn bộ dữ liệu ứng dụng của người dùng, dùng xóa tài khoản. Điều này không xác nhận dữ liệu ở nhà cung cấp AI hoặc bản backup đã bị xóa ngay.

Nếu transaction thất bại, nhật ký, metadata và file vẫn còn. Nếu database commit thành công nhưng xóa file thất bại, API không còn cấp quyền truy cập file đó; công cụ reconciliation sẽ dọn lại:

```powershell
# Chạy tại thư mục gốc repo, cùng .env và thư mục ảnh với backend.
.\.venv\Scripts\python.exe scripts/cleanup-journal-images.py
```

Công cụ giữ ảnh đang được tham chiếu hoặc được job đang phục hồi sử dụng. Chạy lại khi không còn orphan sẽ trả số xóa bằng 0. Tác vụ triển khai cần được vận hành định kỳ; thay đổi này không tự tạo một lịch chạy trên máy cá nhân.

<a id="d10-hieu-nang-va-ngay"></a>

## D10: Hiệu năng và ngày

Benchmark gọi trực tiếp `entries_in_range`, `daily_entry_counts`, `search_entries`; bắt SQL thực tế rồi đo bằng `EXPLAIN (ANALYZE, BUFFERS)`. Nó đối chiếu kết quả với dữ liệu mong đợi, không chỉ ghi thời gian. Dữ liệu giả lập có 10 chủ sở hữu, 731 ngày, nội dung khoảng 600 ký tự, trường hợp từ khóa có/không có kết quả và ký tự `%`, `_` cần được tìm theo nghĩa đen. Transaction luôn rollback dữ liệu giả lập, kể cả khi đo lỗi.

Từ `src/backend`, sau khi chuẩn bị `TEST_DATABASE_URL` và chạy setup ở trên:

```powershell
..\..\.venv\Scripts\python.exe -m scripts.explain_journal_queries --rows 20000 --users 10 --repeats 10
..\..\.venv\Scripts\python.exe -m scripts.explain_journal_queries --rows 100000 --users 10 --repeats 10
```

Kết quả local PostgreSQL 18 ngày 29/11/2026, trung vị của 10 lần đo sau khi truy vấn đã chạy một lần:

| Truy vấn | 20.000 dòng (ms) | 100.000 dòng (ms) |
| --- | ---: | ---: |
| Nhật ký một ngày | 0.019 | 0.031 |
| Đếm theo ngày trong tháng | 0.064 | 0.160 |
| Từ khóa trong khoảng ngày | 0.235 | 1.211 |
| Từ khóa toàn lịch sử, lấy 50 dòng | 1.175 | 1.380 |
| Từ khóa có `%` và `_`, lấy 50 dòng | 5.818 | 5.661 |
| Từ khóa không có kết quả | 5.759 | 48.771 |

Các kế hoạch đều sử dụng `ix_journal_entries_owner_date`. Trường hợp không có kết quả ở bộ 100.000 dòng phải lọc nội dung của 10.000 dòng thuộc một người; p95 đo được 59.935 ms. Chưa thêm index tìm nội dung: mẫu local hiện tại chưa đủ để biện minh chi phí ghi/lưu trữ và yêu cầu extension mới. Cần đo lại với phân bố dữ liệu, truy vấn dài và tải đồng thời thực tế trước khi quyết định, đặc biệt khi lịch sử mỗi người tăng. Đây là thời gian PostgreSQL local, không phải thời gian phản hồi cả trang hoặc cam kết hiệu năng production.

Kiểm tra ngày xác nhận:

- `journal_date` là ngày do người dùng chọn; `created_at` không thay thế ngày đó khi xem lịch/tìm kiếm.
- Hai đầu khoảng ngày đều được tính; thứ tự và phân trang hiện có vẫn được kiểm tra.
- Ngày 29/02/2024 hợp lệ, 29/02/2025 bị từ chối; đổi tháng/năm không làm dịch chuyển ngày đã lưu.
- `16:59:59 → 17:00:00 UTC` là `23:59:59 → 00:00:00` ở Việt Nam. Streak đổi “hôm nay”, nhưng các bài viết không đổi ngày.
- Bỏ trống ngày khi ghi SQL dùng mặc định UTC+7 kể cả khi timezone của phiên database là Honolulu. Các kiểm tra DST/timezone khác của repo tiếp tục được chạy.

## Chạy kiểm tra và truy cập dự án

Kết quả kiểm chứng local ngày 29/11/2026 trên nhánh `codex/week9-data-security`, bắt đầu từ `origin/main` tại `5e7c31c`:

| Kiểm chứng | Kết quả |
| --- | --- |
| Toàn bộ backend | 1.255 passed, 1 skipped; bài kiểm tra tạo runtime role cần admin URL riêng nên không chạy. |
| Frontend | 225 passed. |
| Frontend production build | Thành công. |
| Website, API health, API docs | Đều trả HTTP 200 sau khi khởi động lại. |
| Benchmark | Hai quy mô đều đối chiếu đúng kết quả; không còn journal giả lập sau rollback. |
| Recovery | Ngày 08/12/2026: database khôi phục hiện có khớp toàn bộ 13 bảng; xem báo cáo và giới hạn D08 phía trên. |

Chưa kiểm tra production, tải đồng thời hoặc provider AI thật trong đợt này. Các commit tách theo: kiểm tra cách ly, công cụ recovery, sửa dọn ảnh, benchmark/ngày, rồi tài liệu bàn giao.

**Cập nhật trước PR ngày 08/12/2026:** đã hợp nhất `origin/main` tại `e27cb6b`. Bộ backend đầy đủ có 1.276 bài đạt, 1 bài admin-role bỏ qua và 2 bài Week 9 thất bại vì fake định tuyến hội thoại trên main đã đổi cách lấy từ khóa. Sau khi chỉnh câu hỏi mẫu để khớp nhật ký, chạy lại toàn bộ hai file Week 9 liên quan cùng các bài journal-grounding/recovery: **22 passed**. Không thay đổi assertion bảo mật hoặc mã xử lý ứng dụng để làm test đạt. Frontend: **263 passed**; production build thành công. Các số liệu 29/11 ở trên là kết quả lịch sử, không phải số lượng kiểm thử của main mới.

Từ `src/backend`, với `TEST_DATABASE_URL` đã chuẩn bị:

```powershell
..\..\.venv\Scripts\python.exe -m pytest tests/test_week9_isolation.py tests/test_week9_cleanup.py tests/test_week9_dates.py tests/test_database_recovery.py tests/test_data_setup.py -q
..\..\.venv\Scripts\python.exe -m pytest tests -q
```

Để kiểm tra frontend và chạy dự án, quay lại thư mục gốc:

```powershell
Set-Location ../..
npm.cmd ci
npm.cmd run test:frontend
npm.cmd run build
npm.cmd start
```

`npm start` kiểm tra môi trường Python, chạy migration đến head rồi bật backend và frontend. PostgreSQL phải đang chạy, `.env` phải đúng, và `.venv` đã cài `src/backend/requirements.txt`. Sau khi pull một thay đổi có dependency mới, đồng bộ lại Python bằng `.\.venv\Scripts\python.exe -m pip install -r src/backend/requirements.txt`.

- Website: [localhost:5173](http://localhost:5173).
- API health: [localhost:8000/api/health](http://localhost:8000/api/health), mong đợi `{"status":"ok"}`.
- API docs: [localhost:8000/docs](http://localhost:8000/docs).

Đăng ký tài khoản qua giao diện; các tài khoản seed không đăng nhập được. Để kiểm tra tay D07, dùng hai trình duyệt/hồ sơ riêng; tạo dữ liệu khác nhau, xem lịch/tìm kiếm/ảnh rồi thử URL ID của người kia. Với D09, dùng dữ liệu thử, xóa nhật ký và kiểm tra liên kết cũ trả 404; bài kiểm tra tự động bao phủ trường hợp dữ liệu cũ sai đường dẫn và lỗi ổ đĩa mà giao diện không tạo được. Với D10, tạo các bài chọn ngày 28/02, 29/02, 01/03/2024 rồi đối chiếu lịch và tìm kiếm.

Khi cập nhật code, lưu công việc đang làm rồi `git pull --ff-only origin main` trên nhánh phù hợp, đồng bộ dependency và chạy lại. Nếu frontend chọn cổng khác vì 5173 đang bị chiếm, dừng phiên cũ của dự án và chạy lại để tránh sai cấu hình Origin/cookie.
