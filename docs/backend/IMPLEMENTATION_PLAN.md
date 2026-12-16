# SalesAI — Backend amalga oshirish rejasi (1 → 4C)

Versiya 2.0 · 14.12.2026 · Muallif: Claude Code

## Kontekst

Cursor bilan qilingan STAGE 1–4C backend kodi topilmadi (faqat GitHub’dagi frontend demo bor).
Loyiha egasi 13.12.2026 da qaror qildi: backend TZ (SalesAI_Claude_TZ.md, 2–3-bo‘limlar) asosida
`api/` ichida **noldan quriladi**. Mavjud frontend dizayni va demo rejimi buzilmaydi.

Eski Cursor test sonlari (6/6, 18/18 …) endi faqat tarixiy REPORTED ma’lumot; yangi kod o‘z testlari bilan qabul qilinadi.

## Umumiy qoidalar

- Stek: Node.js (LTS+), TypeScript, Fastify 5, Prisma 7 (`@prisma/adapter-pg`), PostgreSQL 16, Zod, Vitest, oxlint.
- Bazalar: `salesai_dev` (ishlab chiqish) va `salesai_test` (faqat testlar). Testlar faqat `salesai_test` ga ulanadi; boshqa bazaga ulanishga urinsa testlar ishga tushmaydi (himoya).
- PostgreSQL 16: alohida klaster `D:\EskiKompyuter\PostgreSQL\data-salesai`, **port 5433**, faqat 127.0.0.1, `pg_ctl` bilan ishga tushiriladi.
- Maxfiy fayllar (`api/.env`, `api/.env.test`, `api/.bootstrap.local.json`) Gitga tushmaydi. Faqat `api/.env.example` (qiymatsiz).
- Har bosqich oxirida: API typecheck/lint/build/test + FE `tsc -b`/lint/build — 0 xato, 0 warning.
- `main` dan boshqa branchga commit/push mumkin; main ga merge, production deploy va pullik xizmatlar — faqat egasi ruxsati bilan.

## Demo ↔ Live ajratish (frontend)

- `VITE_APP_MODE=demo` (default, Vercel) — hozirgi `src/store` (seed + localStorage `salesai-demo-state`) o‘zgarishsiz.
- `VITE_APP_MODE=live` — sahifalar `src/api/*` klienti orqali `/api/...` ga murojaat qiladi.
- Vite dev: `/api` → `http://127.0.0.1:3001` proxy (prefiks olib tashlanadi). Live :5173, demo :5174 (`--mode demo`).
- Live rejimda demo ma’lumotga yashirin qaytish yo‘q: API xato bo‘lsa — xato holati ko‘rsatiladi.
- Live’da ishlamaydigan modullar (Meta, SIP, AI, audio, billing) `not_configured` holatini ko‘rsatadi.
- Ulanish bosqichma-bosqich: 2-bosqichda auth, 3-da leadlar, 4A–4C da qolganlari.

## Bosqichlar

### 1 — Foundation
- `api/`: Fastify server, env validatsiya (Zod), pino log (token/parol redaksiya), graceful shutdown (SIGINT/SIGTERM).
- Prisma modellar: `Company`, `User`, `Membership` (role ADMIN/SELLER, status ACTIVE/BLOCKED), `Session` (tokenHash, expiresAt, revokedAt).
- Birinchi migratsiya.
- `GET /health/live` → 200; `GET /health/ready` → DB bor 200, yo‘q 503.
- Skriptlar: `dev`, `build`, `start`, `typecheck`, `lint`, `test`, `db:migrate`, `db:migrate:test`.
- Qabul: testlar (live, ready 200, ready 503, 404, config xatosi), typecheck/lint/build 0/0.

### 2 — Auth
- Argon2id parol hash; `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`.
- HttpOnly + SameSite=Lax cookie; serverda faqat sessiya token hashi (SHA-256); muddat va bekor qilish.
- CSRF: double-submit token (`X-CSRF-Token` header) barcha o‘zgartiruvchi so‘rovlarda.
- RBAC: `requireAuth`, `requireRole('ADMIN')`; companyId faqat sessiya/membership’dan.
- Login limiti (hozircha xotirada; 9A da umumiy store).
- Bootstrap: `npm run bootstrap` — `api/.bootstrap.local.json` dan birinchi kompaniya + admin.
- FE: live login/logout/me, himoyalangan routelar.

### 3 — CRM (Lead)
- Modellar: `Lead`, `LeadStatusHistory`, `LeadNote`, `FollowUp`.
- `POST/GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`, `POST /leads/:id/assign`, `/status`, `/notes`, `/follow-ups`.
- Seller faqat o‘ziga biriktirilganlarni ko‘radi; qayta biriktirilgach eski seller ko‘rmaydi.
- Optimistik versiya (`version`) — 409 nizo.

### 3.1 — Sotuv, arxiv, Kanban
- `Sale` (amountSom BigInt, leadId unique, sellerId yopilish vaqtidagi).
- `POST /leads/:id/complete-sale` — sotuv + WON + tarix bitta tranzaksiyada; to‘g‘ridan WON → `SALE_REQUIRED`.
- Arxiv/tiklash; arxivda ochiq follow-uplar CANCELLED.
- FE Kanban drag → API → refresh; xatoda eski ustun.

### 4A — Dashboard va kalendar
- Admin KPI, sotuvchi statistikasi (Asia/Tashkent, oxirgi kun kiradi, max 366 kun).
- Kalendar: follow-uplar; bajarildi deb belgilash.
- KPI ta’riflari hujjatlanadi; savdo summasi ≠ tushgan pul.

### 4B — Sozlamalar va bildirishnomalar
- Kompaniya sozlamalari (timezone ham), profil, parol almashtirish.
- A’zolar: yaratish (vaqtinchalik parol, majburiy almashtirish), rol/status, oxirgi faol admin himoyasi; bloklanganda sessiyalar bekor.
- `Notification`: biriktirish, eslatma, o‘qilgan holati, deduplikatsiya.

### 4C — Eksport
- Filtrlangan CSV, XLSX, PDF (kirill shrift bilan); kompaniya/seller chegarasi serverda.
- 5000 yozuvgacha; 5001 → 413; bo‘sh → 404; formula injection himoyasi.
- Calls eksporti 5B gacha 503 `not_configured`.

### Keyingi (TZ 5–9) — alohida rejalashtiriladi
5A qurilma sinovi → 5B PhoneBinding/CallAttempt/CallEvent → 5C → 6 audio → 7 STT → 8 AI Coach → 9 sinov/reliz.
