# STAGE 4C — Haqiqiy CRM eksportlari (CSV / XLSX / PDF)

**Sana:** 2026-11-13  
**Holat:** CLOSEOUT YAKUNLANDI (lokal). Commit/push/deploy/production yo‘q. Telefoniya/AI boshlanmagan.

Git root: `D:\AI SALES\frontend` (takroriy `frontend/` papka yaratilmagan).

## Inventar — eksport tugmalari

| Joy | Rejim | Dataset |
|-----|--------|---------|
| Live admin Dashboard | live | sales (davr) |
| Live admin Leadlar | live | leads (+ UI filtrlari) |
| Live seller Leadlar | live | leads |
| Live seller Statistika | live | sales (davr) |
| Demo admin (Dashboard, Leadlar, Reports, SellerProfile, Calls, Ads, …) | demo | mavjud client `src/lib/export.ts` |
| Demo seller | demo | client eksport (stats/leads oqimlari saqlangan) |

**Ulanmagan:** `calls` / telefoniya / AI / billing — soxta fayl yo‘q; API `503 EXPORT_UNAVAILABLE`, UI “Ulanmagan”.

## API

- `POST /exports` — CSRF + `requireAuth` (ACTIVE membership + `mustChangePassword` gate)
- Body: `dataset` (`leads`|`sales`|`sellers`|`calls`), `format` (`csv`|`xlsx`|`pdf`), lead filtrlar / sales davr
- Client `companyId` / `role` **ignore** — faqat session kompaniyasi
- Seller: faqat o‘z lead/sotuvlari; admin seller filtr ixtiyoriy
- Natija: **barcha mos yozuvlar**, sahifa size emas
- **Hard limit:** `EXPORT_ROW_LIMIT = 5000`. Mos yozuvlar **> 5000** bo‘lsa: `413 EXPORT_LIMIT_EXCEEDED`, xabar `Natija 5 000 yozuvdan oshdi. Filtrni toraytiring.` — **fayl yaratilmaydi / yuklanmaydi**. Soft `truncated` qisman fayl himoyasi sifatida **ishlatilmaydi**.
- Bo‘sh natija: `404 EXPORT_EMPTY`, xabar `Ma’lumot topilmadi` (umumiy server xatosi bilan aralashmaydi)
- Binary attachment (`cache-control: no-store`); public temp URL yo‘q
- Audit: `export.create` (secretsiz meta)
- Maxfiy maydonlar (parol/hash/session/token) eksportga chiqmaydi

## Fayl sifati

### CSV
- UTF-8 BOM
- Vergul / qo‘shtirnoq / newline escape
- Formula injection: `=+\-@` prefiksiga `'`

### XLSX
- Haqiqiy OOXML ZIP workbook + `autoFilter`
- Telefon / ID / summa — matn (`inlineStr`); foydalanuvchi matni formula sifatida bajarilmaydi
- **Excel aniqlik qoidasi:** `2^53-1` dan katta butun summalar matn sifatida saqlanadi (`moneyAsText` / `amountCell`); barcha so‘m ustunlari matn — float yo‘qolishi yo‘q

### PDF
- Embedded Arial TTF (Identity-H / FontFile2) — o‘zbekcha/kirill
- Uzun matn o‘raladi; ko‘p sahifada jadval sarlavhasi + sahifa raqami
- Subtitle: filtr/davr + tayyorlangan vaqt (Asia/Tashkent)

**Terminologiya:** savdo `Summa (so‘m)` — “kelib tushgan pul” deb atalmaydi.

## FE

- `LiveExportDialog` + `exportApi.downloadExport` (lazy blob / `URL.createObjectURL` + `a.download`)
- “Tayyorlanmoqda…”, takroriy bosish blok, muvaffaqiyat faqat fayl tayyor bo‘lganda
- `EXPORT_EMPTY` → UI `Ma’lumot topilmadi`
- `EXPORT_LIMIT_EXCEEDED` → UI `Natija 5 000 yozuvdan oshdi. Filtrni toraytiring.`
- Live xatoda demo faylga fallback **yo‘q**; 401 → login
- Demo: mavjud `src/lib/export.ts` (formula sanitize + autoFilter) saqlangan
- Yangi dependency qo‘shilmagan

## Real DB testlar (`salesai_test`)

`npx vitest run` → **61/61 PASS** (shu jumladan `exports.test.ts` **11**).

Qamrov: company/seller izolyatsiya, soxta `companyId` e’tiborsiz, filtr, >1 sahifa eksport, bo‘sh (`EXPORT_EMPTY`), calls unavailable, katta summa aniqligi, CSV/XLSX/PDF qator soni mosligi, mustChangePassword blok, **5000 OK / 5001 → EXPORT_LIMIT_EXCEEDED (faylsiz)**, builder: BOM/escape/formula/XLSX reopen/PDF FontFile2+glyph.

## CLOSEOUT — alohida natijalar

| Band | Natija |
|------|--------|
| **5000 / 5001 limit** | **PASS** — real Postgres: 5000 → CSV OK (`x-export-rows: 5000`); 5001 → `413 EXPORT_LIMIT_EXCEEDED`, body xabar filtr haqida, binary yo‘q |
| **Admin browser download** | **PASS** — live admin UI CSV/XLSX/PDF tugmalari; `createObjectURL` download hook orqali saqlangan (`api/tmp-qa-exports/browser-download/admin-{csv,xlsx,pdf}`). Native Chrome Downloads papkasi shart emas |
| **Seller browser export** | **PASS** — `seller4c-closeout@salesai.local` live UI → CSV; 28× `PDF4C-Jahongir`; `OTHER-SELLER-ONLY-4C` yo‘q; assignee `Closeout Seller 4C` |
| **Yuklangan fayllarni qayta ochish** | **PASS** — CSV BOM+28 qator; XLSX OOXML sheet entries; PDF `%PDF-1.4`, 7 page, FontFile2 + Identity-H |
| **PDF vizual tekshiruvi** | **PASS** — pdf.js render (Chrome native viewer blank edi): kirill/ўзбек matn, uzun `Mahsulot` wrap, 7 sahifa, sarlavha takrorlanadi, `1 / 7`… |
| **Bo‘sh natija UI** | **PASS** — `Ma’lumot topilmadi` (server umumiy xatosi emas) |
| **mustChangePassword + refresh** | **PASS** — live seller: DB flag `true` → `/auth/me` refresh `mustChangePassword: true`; `POST /exports` → `403 MUST_CHANGE_PASSWORD`; flag qayta `false` |
| **Pointer / DataTransfer DnD** | **NOT VERIFIED** — alohida ochiq band; DataTransfer tekshiruvi Pointer PASS deb belgilanmagan |

### Browser dalil joylashuvi

`api/tmp-qa-exports/browser-download/`:

- `admin-csv.csv`, `admin-xlsx.xlsx`, `admin-pdf.pdf`
- `seller-leads.csv`

API-only yozilgan fayl browser download dalili sifatida ishlatilmagan.

## Lint / typecheck / build

| Tekshiruv | Natija |
|-----------|--------|
| API `tsc --noEmit` | PASS |
| API `vitest run` | **61/61 PASS** |
| API `npm run build` | PASS |
| FE `tsc -b` | PASS |
| FE `oxlint src` | **0 error, 0 warning** (exit 0) |
| FE `npm run build` | PASS |

## Cheklovlar / NOT VERIFIED

- Telefoniya / AI / billing eksport yo‘q
- Pointer DnD / DataTransfer **NOT VERIFIED** (alohida ochiq)
- Native OS Downloads papkasiga avtomatik yozish — vosita CDP download denied; **browser download event + saveAs/hook** tekshiruvi PASS (yuqorida)
- Commit / push / deploy / production yo‘q
