# Nhập bài Instagram của nhà tổ chức thành sự kiện chờ duyệt (blueprint v3, 2026-11-07)

Một nút trong Console, không chạy ngầm, không lịch. Admin bấm thì đọc bài mới của nhà tổ chức trên Instagram, mỗi đêm nhạc thành một sự kiện **chờ duyệt** trong hàng duyệt sẵn có; duyệt mới lên site. Bản này thay blueprint gốc và bản "v2 đã chốt" của Meta AI, viết theo code hiện có.

## 1. Sửa gì so với v2 của Meta AI

| v2 (Meta AI) | v3 | Vì sao |
| --- | --- | --- |
| Instagram tự lấy phải chờ App Review (phase 2) | **Lấy ngay** bằng Business Discovery qua tài khoản Instagram Business của chính FeestFinder | Business Discovery đọc bài công khai của mọi tài khoản Business/Creator; admin có vai trò trong app dùng được ở Standard Access, không cần App Review, không cần CINÉ cấp quyền |
| Chỉ lưu link ảnh, hết hạn thì sync lại | **Tải poster về** thành ảnh của chính sự kiện (`purpose=cover`), `/img` resize như mọi ảnh | Link CDN của Meta có chữ ký và hết hạn sau vài ngày: ảnh sẽ vỡ trên site giữa hai lần sync. Ảnh của chính sự kiện được phép upload (quy tắc Images) |
| `/img?url=…&w=512` | `/img/<w>x<h>/<key>.webp` qua `imgAttrs`/`Fit` như hiện tại | `/img` không phải proxy mở: chỉ phục vụ ảnh mà một dòng dữ liệu đang hiển thị |
| Sync logo + banner của nhà tổ chức | **Bỏ** | Instagram không có banner; ảnh đại diện chỉ 320px và cũng hết hạn; Facebook cover cần quyền Page. Logo/cover của nhà tổ chức vẫn là link do team hoặc nhà tổ chức đặt một lần |
| Thêm cột `logo_url`, `banner_url`, `instagram_handle`, `facebook_*` cho organisers | **Không thêm** | `organizers.logo_url`, `cover_url` đã có; handle đọc từ `organizers.links.instagram` |
| Thêm `status=draft`, `source_platform`, `source_url`, `dedup_key`, `import_run_id` cho events | **Không thêm** | Trạng thái chờ duyệt là `in_review` (`createCandidate`); nguồn ở `event_sources` (`provider`, `source_url`, `external_id`); chống trùng là `resolve.ts` |
| Bảng `import_runs` | **Không**: một dòng `audit_log` mỗi lần nhập | Ai bấm, lúc nào, bao nhiêu: `appendAudit` đã có, Console đã hiện |
| Endpoint `/console/organisers/:id/…` | `POST /admin/organizers/:id/instagram-import` | API của team nằm ở `/admin/*`; Console là web |
| Nút tắt ở Console > Events | **Bỏ** | Lean UI: một chỗ, ở trang nhà tổ chức |
| Ngày không có năm thì để `null` | **Quy tắc tất định**: ngày đầu tiên khớp, tính từ ngày đăng; thứ trong tuần phải khớp, không khớp thì không tạo | Không đoán, nhưng cũng không bắt admin gõ tay mọi bài |
| Facebook giữ cột + cờ `facebook_enabled` | **Không giữ gì** cho Facebook | Không dùng thì không viết (bật Facebook sau là một provider mới, vài chục dòng) |
| Tạo gallery cho carousel | **Chỉ ảnh đầu làm cover** | Site không có gallery sự kiện ngoài ảnh fan chụp (`recap`) |

## 2. Việc của owner trước khi code chạy được

1. Một Facebook Page của FeestFinder nối với một tài khoản **Instagram Business** của FeestFinder (vd. `@feestfinder`).
2. Trong app Meta hiện có (`FACEBOOK_APP_ID`), thêm sản phẩm "Instagram API with Facebook Login"; quyền `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`, `pages_show_list` ở **Standard Access** (chỉ người có vai trò trong app dùng).
3. Tạo **System User** trong Business Manager (token không hết hạn), gán Page + tài khoản IG; sinh token với 4 quyền trên.
4. Đặt trong Vercel (dự án `feestfinder`, API): `META_ACCESS_TOKEN` (secret), `META_IG_USER_ID` (id tài khoản IG của FeestFinder). Không bao giờ ghi vào repo.
5. Xin CINÉ một lời đồng ý dùng poster của họ trên FeestFinder (bản quyền poster là của họ; nhập kỹ thuật được không có nghĩa là được đăng lại).

Không có 2 biến môi trường thì tab vẫn hiện, chỉ còn cách dán caption (mục 6).

## 3. Luồng

```
Console > Nhà tổ chức > CINÉ Saigon > [Nhập bài từ Instagram]
  POST /admin/organizers/:id/instagram-import        (admin, chạy trong request, ≤ 25 bài)
  1. Handle từ organizers.links.instagram; không có -> 400 "Chưa có link Instagram"
  2. Graph: GET /{META_IG_USER_ID}?fields=business_discovery.username(<handle>){
        media.limit(25){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}}}
  3. Bỏ bài đã nhập: event_sources.external_id = 'ig:<media id>' (kể cả sự kiện đã bị trả lại)
  4. Claude (một lần cho cả lô): mỗi caption -> có phải một đêm nhạc không, tên, ngày/giờ thô
     như viết trong caption, line-up đúng chữ trong caption, venue nếu có, style trong STYLES,
     mô tả vi + en; mỗi trường kèm câu trích làm bằng chứng, không có thì null
  5. Code (không phải Claude) quyết ngày, kiểm bằng chứng, chống trùng:
       resolve.scoreMatch >= 70 -> thêm nguồn vào sự kiện có sẵn (không tạo mới)
       45-69 -> createCandidate + cờ possible_duplicate (2 đêm cùng ngày ở CINÉ rơi vào đây)
       < 45 -> createCandidate
  6. Poster: tải media_url (reel: thumbnail_url; carousel: ảnh đầu), kiểm bằng sharp, lưu như
     upload purpose=cover; không tải được -> sự kiện vẫn tạo, không cover
  7. event_sources: provider 'instagram', source_url = permalink, external_id 'ig:<id>', evidence = caption gốc
  8. appendAudit 'instagram.import' {mới, đã có, cần nhập tay, lỗi}
  -> { created: [...], merged: [...], manual: [{permalink, lý do}], skipped: n }
```

Chạy trong request: 25 bài, một lần gọi Graph, một lần gọi Claude, tải ảnh song song 4: khoảng 15-30 giây, dưới giới hạn hàm của Vercel. Không cần bảng run, không cần poll. Bấm hai lần thì lần hai trả "Mới 0".

## 4. Dữ liệu: một migration

`069_event_source_evidence.sql`: `alter table event_sources add column if not exists evidence text;` (caption gốc, để đối chiếu ở tab "Nguồn và bằng chứng"). Không thêm bảng nào.

## 5. File

Backend (`festfinder-backend/src/`):

- `services/meta.ts`: `GRAPH = 'https://graph.facebook.com/v26.0'` (một hằng dùng chung; `services/oauth.ts` đang ở **v21.0, hết hạn 21/01/2027**, nên chuyển sang hằng này luôn), `igMedia(ctx, handle)` gọi Business Discovery; lỗi Meta `code 190` -> `AppError` "Token Meta hết hạn", `code 110`/`business_discovery` không thấy -> "Tài khoản không phải Business/Creator hoặc không tồn tại". Gọi qua một fetcher trong `ctx` (`ctx.fetchGraph`) để test thay được, như `fetchImage`/`fetchAudio`.
- `services/ingest/instagram.ts`: `importInstagram(ctx, organizerId, admin)`: bước 3-8; dùng `createCandidate` (truyền `organizer` = CINÉ), `scoreMatch`, `appendAudit`.
- `services/ingest/extract.ts`: lời gọi Claude có cấu trúc (tool use với JSON schema), cùng client và `config.anthropicModel` như `services/translate.ts`; không có `ANTHROPIC_API_KEY` -> 503 "Chưa bật Claude".
- `services/ingest/when.ts`: quy tắc ngày ở mục 6, thuần, có test riêng.
- `services/uploads` (chỗ `routes/uploads.ts` đang lưu): tách hàm `storeImage(ctx, bytes, purpose, owner)` để route upload và việc nhập poster dùng chung.
- `routes/admin/organizers.ts`: thêm `POST /admin/organizers/:id/instagram-import` (body tuỳ chọn `{ posts: [{ caption, url, uploadId? }] }` cho cách dán tay).

Web (`festfinder-web/src/kd/console/organizers/`): trong trang chi tiết (`app/(kd)/console/organizers/[id]`), một khối "Instagram": handle, nút `acc` "Nhập bài mới", kết quả một dòng "Mới n · Đã có n · Cần nhập tay n" với link "Mở hàng duyệt", danh sách bài cần nhập tay (link bài + lý do), lần nhập gần nhất (từ audit). Một mục gập "Dán caption" (caption, link bài, upload poster) cho bài không lấy được qua API. Không thêm gì ở Console > Events.

## 6. Quy tắc

**Ngày** (`when.ts`, code quyết, Claude chỉ trích chữ):

- Đọc `DD.MM`, `DD/MM`, `DD-MM`, `20 Nov`, `Nov 20`, kèm thứ nếu có (`FRI`, `Thứ Sáu`, `T6`).
- Năm: lần xuất hiện đầu tiên của ngày-tháng đó **từ ngày đăng bài trở đi** (theo múi giờ của thành phố nhà tổ chức), trong vòng 180 ngày. Bài đăng 20/12 ghi `06.01` -> 06/01 năm sau.
- Có thứ mà không khớp ngày -> không tạo, vào "Cần nhập tay: thứ không khớp ngày".
- Không có ngày, hoặc ngày đã qua -> không tạo ("Cần nhập tay: không thấy ngày" / bỏ qua nếu đã qua).
- Giờ: theo caption; không có thì để trống, hàng duyệt đã báo thiếu.

**Không bịa** (kiểm bằng code sau Claude): tên, từng nghệ sĩ và venue phải xuất hiện nguyên chữ trong caption (bỏ dấu, không phân biệt hoa thường); trường nào không có trong caption bị xoá. Venue không có -> venue quen của nhà tổ chức (venue của sự kiện gần nhất của họ).

**Viết lại**: 2-3 câu mỗi ngôn ngữ, bỏ CTA ("inbox đặt bàn", hotline, giá bàn), không thêm điều caption không nói. Đánh dấu `auto_translated` cho cả hai ngôn ngữ để trang hiện "Bản dịch tự động"; caption gốc ở `event_sources.evidence`.

**Bài không phải đêm nhạc** (menu, tuyển dụng, recap): Claude đánh `is_event = false` -> bỏ qua, đếm vào `skipped`.

**Trùng ngày** (DANGRANGTO và Bassjackers cùng 20/11): `scoreMatch` chấm ngày + venue = 50, tên và line-up khác -> hai sự kiện riêng, mỗi cái mang cờ `possible_duplicate` như mọi ứng viên hiện nay; admin quyết ở hàng duyệt.

**Poster 4:5 vào hero 16:9**: người duyệt chỉnh điểm giữ bằng `FrameButton` sẵn có ở hàng duyệt.

## 7. Test (`festfinder-backend/test/instagram-import.test.ts`, fetcher Graph và Claude giả)

- Bấm hai lần: lần hai `created = 0`.
- Bài bị trả lại không quay lại ở lần nhập sau.
- Hai đêm cùng ngày ở cùng venue: hai sự kiện, cả hai có `possible_duplicate`.
- Một đêm đã có trên site (khớp ≥ 70): thêm nguồn, không tạo mới.
- `when.ts`: 20/12 -> `06.01` thành năm sau; `FRI 06.11` sai thứ -> cần nhập tay; không ngày -> cần nhập tay.
- Reel lấy `thumbnail_url`; carousel lấy ảnh con đầu; tải ảnh lỗi -> sự kiện không cover.
- Claude trả nghệ sĩ không có trong caption -> bị xoá.
- Meta `code 190` -> 4xx với "Token Meta hết hạn", không tạo gì.
- Không phải admin -> 403. Không có `META_*` -> chỉ đường dán caption chạy.
- E2E `e2e/next/backoffice.spec.ts`: admin bấm nhập trên trang nhà tổ chức (Graph giả của bản preview), thấy dòng kết quả, mở hàng duyệt thấy sự kiện.

## 8. Quy tắc trong CLAUDE.md cần owner đồng ý sửa

- **Feest Radar was removed**: thêm "trừ việc admin bấm nhập bài Instagram của một nhà tổ chức (Business Discovery, không lịch, mọi kết quả chờ duyệt)".
- **Sources**: "No link from … Facebook is fetched" giữ nguyên (v3 không đọc Facebook); thêm "Instagram chỉ qua Graph API chính thức, không đọc trang instagram.com".
- **Images**: thêm "poster nhập từ Instagram lưu như ảnh của chính sự kiện (`purpose=cover`), không bao giờ lưu link CDN của Meta".

## 9. Cắt khỏi phạm vi (và lý do)

Facebook (cần App Review + quyền Page), đồng bộ logo/banner, gallery, bảng `import_runs`/`event_drafts`/`MEDIA`, nút tắt ở Events, chạy nền + poll, token mã hoá theo nguồn (một System User token trong Vercel là đủ cho một nút của team).

Nguồn kiểm: [Business Discovery](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery) (quyền cần, chỉ Business/Creator, `media_url` bị bỏ với video có nhạc bản quyền), [Graph API changelog](https://developers.facebook.com/docs/graph-api/changelog) (v21.0 hết hạn 21/01/2027), [Access levels](https://www.tryadeli.com/blog/instagram-business-discovery-api) (Standard Access cho người có vai trò trong app).
