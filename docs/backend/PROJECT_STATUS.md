# SalesAI — PROJECT_STATUS

Ish jurnali. Eski yozuvlar o‘chirilmaydi, yangilari pastga qo‘shiladi.
Holatlar: REPORTED · PASS · PARTIAL · FAIL · BLOCKED · NOT VERIFIED · TODO · DEFERRED

## Seans 1 — 14.12.2026 — Audit (faqat o‘qish)

**Lokal yo‘l:** D:\AI SALES\frontend · **Branch:** main (origin/main bilan bir xil) · **Commit:** 293f7e0
**Muhit:** Windows 10, Node v26.14.0, npm 11.21.3

### Asosiy topilma — BLOCKED
Bu kompyuterdagi nusxa GitHub’dan yangi olingan va **faqat frontend demo** versiyasi:
- `api/` papkasi yo‘q (Fastify, Prisma, schema, migratsiyalar, testlar — yo‘q).
- `docs/backend/` (STAGE_0…4C, IMPLEMENTATION_PLAN) yo‘q.
- Frontendda live rejim yo‘q: `VITE_APP_MODE` ishlatilmaydi, `vite.config.ts` da `/api` proxy yo‘q, `src/` ichida birorta `fetch`/API chaqiruvi yo‘q. Barcha ma’lumot `src/store` (seed + localStorage) dan keladi.
- Diskdagi D:, Desktop, Documents, Downloads (chuqurlik 6) bo‘yicha SalesAI’ga tegishli `schema.prisma`, `STAGE_4C*`, `.bootstrap.local.json` topilmadi.

Xulosa: Cursor hisobotidagi STAGE 1–4C (backend, auth, CRM, dashboard, sozlamalar, eksport) **bu nusxada mavjud emas**, shuning uchun ularni tekshirib bo‘lmaydi. TZ 1.2-band bo‘yicha noldan qayta yaratilmadi.

### Bajarilgan tekshiruvlar (frontend demo)
| Buyruq | Exit | Natija |
|---|---|---|
| `npx tsc -b` | 0 | 0 xato |
| `npm run lint` (oxlint) | 0 | 0 xato, 0 warning |
| `npm run build` | 0 | build o‘tdi (~0.75 s), `dist/` (gitignore’da) |
| API typecheck/build/test | — | BLOCKED: `api/` yo‘q |
| DB / migratsiya | — | BLOCKED: schema va migratsiyalar yo‘q |

### Frontend demo holati
- 37 route (`src/App.tsx`), admin 16, seller 13, auth 4 sahifa fayli.
- `src/pages/seller/LeadDetail.tsx:52` — `tel:` havolasi `e.preventDefault()` bilan bloklangan (demo simulyatsiya). Live qo‘ng‘iroq tugmasi yo‘q → 5A tayyor emas.
- Audio, transkript, AI Coach, Meta, SIP — faqat demo/mock (`src/store/seed.ts`, `analysis.ts`). Haqiqiy funksiya deb hisoblanmaydi.

### Kimdan nima kerak
Loyiha egasidan: backend va live-frontend ishlangan **asl kompyuterdagi to‘liq papka** (api/, docs/backend/, o‘zgartirilgan src/) — USB/arxiv orqali yoki o‘sha kompyuterdan GitHub’ga alohida branch qilib push. Maxfiy fayllar (.env, .bootstrap.local.json) Gitga qo‘shilmasin; ularni alohida xavfsiz yo‘l bilan.

### Keyingi bitta aniq qadam
To‘liq lokal nusxani olish → qayta audit (API typecheck/build/test salesai_test bazasida, migratsiyalar, UI→API→DB moslik).

## Seans 2 — 14.12.2026 — Backend boshlandi va to‘xtatildi; frontend audit

### Backend (to‘xtatildi, egasi qarori: avval frontend)
- PostgreSQL 16 topildi: servis `postgresql-x64-16`, D:\PostgreSQL, **port 5433**, scram-sha-256 (parol kerak). Baza yaratilmadi, migratsiya qilinmadi.
- Yaratilgan va saqlangan fayllar (o‘chirilmadi): `docs/backend/IMPLEMENTATION_PLAN.md`, `api/package.json`, `api/package-lock.json`, `api/node_modules/`, bo‘sh `api/src`, `api/prisma`, `api/test`, `api/scripts`.

### Frontend audit (faqat o‘qish, kod o‘zgarmadi)
- Route: 37 ta (admin 18, seller 13, auth 3, redirectlar). 8 dialog (lead qo‘shish/tahrir, biriktirish, follow-up, sotuv, taklif, foydalanuvchi, eksport).
- Responsive: 33 sahifa × 320/390/768/1440 (132 holat) Chrome’da iframe skaneri bilan — **gorizontal toshish topilmadi**. 320px da Leadlar vizual ko‘rildi — joyida.
- Ko‘pchilik amallar demo store’ni haqiqatan o‘zgartiradi (localStorage) va toast beradi; tashqi xizmatlar (SIP, Meta, email, to‘lov, 2FA, parol) "(demo)" deb ochiq belgilangan.
- Bo‘sh holat (StateBlock) yo‘q sahifalar: Dashboard, Reports, Ads, Integrations, Calendar, seller Home/Statistics/Profile.
- Live API qatlami yo‘q: `fetch`/API klient, `VITE_APP_MODE`, `/api` proxy, loading/xato holatlari server uchun yo‘q.
- 49 maket papkasi topilmadi → Q01 solishtiruvi BLOCKED.

## Seans 3 — 15.12.2026 — Maketsiz frontend ishlari

**Branch:** main · commit 293f7e0 (o‘zgarishlar commit qilinmagan)

### Bajarildi
1. **Bo‘sh holatlar** (mavjud `StateBlock`, yangi dizayn yo‘q): Dashboard, Hisobotlar, Reklamalar, Integratsiyalar, Kalendar (desktop haftalik), sotuvchi Bosh sahifa, Statistika. Profil — ro‘yxat/ma’lumot bloki yo‘q, bo‘sh holat kerak emas.
2. **Demo/live karkasi:** `src/lib/mode.ts` (`VITE_APP_MODE`, default demo), `src/env.d.ts`, `src/lib/api.ts` (fetch, `credentials: 'include'`, `X-CSRF-Token` ← `salesai_csrf` cookie, `ApiError` turlari network/timeout/http/parse/aborted, 15 s timeout, `checkServer()` → `/health/ready`), `vite.config.ts` dev proxy `/api` → `http://127.0.0.1:3001`.
3. **Live gate** (`src/live/LiveApp.tsx`): live’da demo store umuman yuklanmaydi (E11). Server yo‘q → "Server ulanmagan" + Qayta urinish; server bor → modullar ro‘yxati, hammasi `not_configured` (Q06, `src/live/integrations.ts`).
4. **5A qo‘ng‘iroq tugmasi** (`src/lib/callIntent.ts`, `src/components/CallButton.tsx`): faqat `+998XXXXXXXXX` (bo‘sh joy/chiziq e’tiborsiz); noto‘g‘ri raqam / arxiv (`Lead.archivedAt`) / ruxsat yo‘q → tugma o‘chiq va sabab ko‘rinadi; live’da `tel:` havola, "ulandi" ko‘rsatilmaydi; demo’da simulyatsiya avvalgidek.

### Tekshiruv
| Buyruq / sinov | Natija |
|---|---|
| `npx tsc -b` | exit 0 |
| `npm run lint` | exit 0, 0 xato, 0 warning |
| `npm run build` | exit 0 |
| callIntent skript-sinovi (node) | 11/11 PASS |
| Brauzer live, server yo‘q, 390 + 1440 | "Server ulanmagan (HTTP 502)", retry ishlaydi |
| Brauzer live, vaqtinchalik /health/ready stub | "Server ulangan" + 7 modul "Sozlanmagan" |
| Brauzer demo, bo‘sh store, 7 sahifa × 390/1440 | 14/14 bo‘sh holat ko‘rindi, toshish 0 |
| Brauzer demo, oddiy holat | Dashboard o‘zgarmagan; sotuvchi qo‘ng‘iroq → simulyatsiya; console error 0 |

### Keyingi
Maketlar berildi → DESIGN_AUDIT (49 ekran).

## Seans 4 — 15–16.12.2026 — Backend noldan qurildi (1 → 4C) va frontend live rejimga ulandi

**Branch:** `backend/rebuild` (origin/main’dan) · push qilingan · main’ga merge qilinmagan (egasi ruxsati kerak)
**Muhit:** Windows 11, Node v26.15, PostgreSQL 16 — alohida klaster `D:\EskiKompyuter\PostgreSQL\data-salesai`, port 5433, faqat 127.0.0.1 (Windows servisi emas, `pg_ctl` bilan ishga tushiriladi). Bazalar: `salesai_dev`, `salesai_test`.

### Commitlar
| Commit | Bosqich |
|---|---|
| (1-commit) | 1 — Fastify, Prisma 7, health, config, graceful shutdown |
| 8c23e93 | 2 — login/me/logout, Argon2id, HttpOnly sessiya (faqat SHA-256 hash), CSRF double-submit, RBAC, login limiti, bootstrap |
| ddf141d | 3 / 3.1 — leadlar, statuslar, tarix, izohlar, follow-up, sotuv (bitta tranzaksiya), arxiv, optimistik versiya |
| 17910dc | 4A — dashboard KPI, kunlik qatorlar, manba/status/voronka, sotuvchilar jadvali (Asia/Tashkent) |
| ab870bc | 4B — kompaniya/profil/a’zolar (vaqtinchalik parol, oxirgi admin himoyasi), bildirishnomalar, eslatma sweep |
| 72a3125 | 4C — CSV/XLSX/PDF eksport (DejaVu shrift), 5000 limit, 413/404, formula injection himoyasi |
| 4d1da7b | Mijoz tomondagi UUID (idempotent yaratish), sotuvlar ro‘yxati, status CRUD/tartib |
| f8d4e92 | Frontend live rejim: login, majburiy parol almashtirish, barcha CRM amallari API orqali, server eksporti, ulanmagan modullar holati |

### Tekshiruv
| Buyruq / sinov | Natija |
|---|---|
| `api`: `npm run typecheck` | exit 0 |
| `api`: `npm run lint` (oxlint) | 0 xato, 0 warning |
| `api`: `npm test` (salesai_test) | 6 fayl, **74/74 PASS** |
| `api`: build + `node dist/server.js` | /health/live va /health/ready → ok |
| FE: `npx tsc -b`, `npm run lint`, `npm run build` | exit 0, 0/0 |
| PDF namunasi (6 sahifa) | kirill va ‘ to‘g‘ri, bo‘sh sahifa yo‘q |
| Brauzer live, 1440: admin login → vaqtinchalik parolni almashtirish → dashboard (bo‘sh, haqiqiy) → sotuvchi yaratish (parol bir marta ko‘rsatiladi) → lead qo‘shish → “Sotib oldi” → sotuv dialogi → hisobotlar | PASS, ma’lumot bazadan |
| Brauzer live: eksport sales.xlsx / leads.pdf / sellers.csv | 200, fayl nomi va qator soni to‘g‘ri; calls → 503 |
| Brauzer live, 390: sotuvchi login → parol almashtirish → bosh sahifa, leadlar, profil | PASS |
| Ulanmagan bo‘limlar (qo‘ng‘iroqlar, AI, reklama, Meta, xabarlar, billing, 2FA) | “hali ulanmagan” holati, demo ma’lumot yo‘q (E11) |

### Live rejimda hali yo‘q (keyingi bosqichlar)
Telefoniya/audio (5–6), transkripsiya (7), AI Coach va lead bahosi (8), Meta Lead Ads, billing, 2FA, email/Telegram xabarnomalar, taklif havolasi (hozircha admin vaqtinchalik parol beradi).

### Egasi ruxsatini kutayotganlar
1. Production uchun hosting va PostgreSQL (pullik bo‘lishi mumkin) tanlash.
2. `backend/rebuild` → `main` merge (Vercel production deploy shu bilan ishga tushadi).
3. Vercel env: `VITE_APP_MODE=live`, `VITE_API_BASE` (API manzili).
4. Domen.
