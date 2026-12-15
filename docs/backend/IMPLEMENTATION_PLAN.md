# Backend integratsiya rejasi (STAGE 0 → 1…9)

**Asos:** [`STAGE_0_AUDIT.md`](./STAGE_0_AUDIT.md)  
**Frontend saqlanadi:** mavjud Vite + React + TypeScript SPA (`D:\AI SALES\frontend` / Aisales).  
**Bu hujjat:** reja va shartnomalar.  

**Holat (2026-11-13):** STAGE 1–4C **yakunlandi**. **STAGE 5A** tayyorgarlik — [`STAGE_5A_DEVICE_PILOT.md`](./STAGE_5A_DEVICE_PILOT.md): live lead `tel:` dialer (SIM); qurilma sinovlari **NOT VERIFIED**. APK/SIP/upload/AI yo‘q. Telefoniya/AI avtomatik boshlanmaydi.

**Tasdiqlangan qarorlar:** backend `api/`; Fastify + TS + PostgreSQL + Prisma; auth = HttpOnly cookie + CSRF.

---

## 1. Tavsiya etilgan arxitektura

### Nima uchun Node.js + TypeScript + PostgreSQL + Prisma

| Tanlov | Sabab (kod va ish yukiga asosan) |
|--------|----------------------------------|
| **Node.js + TypeScript** | Frontend allaqachon TS; tip larni (`Lead`, `Call`, `Analysis`) API DTO sifatida ulashish oson; bitta til stack. |
| **HTTP framework: Fastify** (asosiy nomzod) | Oddiy REST, past overhead, Zod/TypeBox schema, yaxshi TypeScript DX. Express ham ishlaydi — lekin Fastify validation va plugin modeli telefoniya webhook + fayl upload uchun qulayroq. NestJS — jamoa kichik bo‘lsa ortiqcha. |
| **PostgreSQL** | Multi-tenant CRM, status tarixi, analytics aggregatsiya, FK integrity. |
| **Prisma** | Tez schema + migratsiya; TypeScript client; boshlang‘ich tezlik. Murakkab hisobotlarda keyinroq raw SQL/views qo‘shiladi. |
| **Hosting (boshlang‘ich)** | API: **Railway / Render / Fly.io** (Postgres bilan). Frontend Vercel’da qoladi. Monorepo keyinroq (`apps/web`, `apps/api`) — STAGE 1 da alohida `backend/` papka yoki repo ichida `api/` yetarli. |
| **Object storage** | Recording uchun S3-compatible (Cloudflare R2 / AWS S3). URL imzolangan; frontendga maxfiy kalit chiqmaydi. |
| **Job queue** | Boshlanishida Postgres-backed queue (masalan `pg-boss`) yoki BullMQ+Redis. Transkripsiya/AI fon vazifalari HTTP request ichida bajarilmasin. |

### Qatlamlar (ajratilgan)

```
[ Vite SPA ]  --HTTPS JSON-->  [ API: auth + CRM + calls ]
                                    |
                    +---------------+---------------+
                    |               |               |
              [ PostgreSQL ]  [ Object storage ]  [ Worker ]
                                                    |
                                      telephony webhooks*
                                      transcription*
                                      AI analysis*
```

\*Provider hali tanlanmagan — pastdagi endpointlar **taxminiy shartnoma**, haqiqiy integratsiya emas.

1. **Oddiy HTTP API** — auth, company, leads, follow-ups, calls metadata, settings, notifications, export data.
2. **Telefoniya / media gateway** — alohida modul; webhook imzo tekshiruvi; call session ID ni ichki `Call.id` bilan bog‘lash.
3. **Audio saqlash** — recording fayllari DB’da emas, object storage’da; DB’da metadata + retention.
4. **Transkripsiya / AI worker** — call completed → enqueue → transcript → analysis → notification; seller suhbat paytida AI aralashmaydi (mahsulot talabi).

### Repo tuzilmasi

**Qabul qilingan:** Aisales ichida `api/` (alohida `package.json` + lockfile). Frontend root `npm ci` / Vercel build o‘zgarishsiz qoladi (`vercel.json` faqat Vite `dist`). API alohida hostga deploy qilinadi.

---

## 2. Multi-tenant va ruxsat qoidalari

### Izolyatsiya

- Har business qatorida `companyId`.
- Middleware: JWT/session → `userId` + `companyId` + `role`.
- Barcha repository query: `WHERE companyId = :companyId` (seller bo‘lsa qo‘shimcha `sellerId` / assignment).
- Cross-company IDOR testlari majburiy (STAGE 2+).

### Rollar (boshlang‘ich)

| Rol | Ko‘radi / qiladi |
|-----|------------------|
| **admin** | Kompaniya leadlari, barcha call/analysis, seller boshqaruvi, sozlamalar, billing UI, eksport, integratsiyalar, audit o‘qish |
| **seller** | Faqat o‘ziga biriktirilgan leadlar; o‘z qo‘ng‘iroqlari, follow-uplari, o‘z statistikası; o‘z call analysis/transcript; sozlamalarning shaxsiy qismi |

Kelajak: `manager` (jamoa scope) — schema’da role enum kengaytiriladigan qilib qoldiriladi.

### Sotuvchi ko‘rmasligi kerak

- Boshqa seller leadlari / callari / follow-uplari
- Billing / tarif boshqaruvi
- Integratsiya OAuth secretlari, telephony tokenlari
- Kompaniya rollar matritsasini o‘zgartirish
- Barcha kompaniya audit logi (ixtiyoriy: o‘z harakatlari)

### Admin vakolatlari

- Lead assign / reassign, status taxonomy
- User invite / block
- AI va telephony sozlamalari (secretlar serverda)
- Analysis review (`reviewedSummary`)
- Export

Serverda `RolePolicy` jadvali (hozirgi `settings.roles` UI matritsasiga mos) — **runtime enforcement API’da**, faqat UI’da emas.

---

## 3. Demo vs live rejim chegarasi

| Qoida | Tafsilot |
|-------|----------|
| Aniq rejim | `VITE_APP_MODE=demo\|live` (yoki `import.meta.env`). Build vaqtida belgilangan. |
| Live xatosida demo’ga yashirin fallback **yo‘q** | API 5xx/offline → xato UI (`StateBlock` / toast); localStorage seed’ga silent switch qilinmaydi. |
| Demo → production DB avtomatik migrate **yo‘q** | “Demo ma’lumotlarni tiklash” faqat demo mode’da; live’da tugma yashirin yoki o‘chirilgan. |
| Secretlar | Faqat server env (`DATABASE_URL`, telephony, AI, storage). Frontendga faqat public API base URL. |
| Ulanmagan tashqi xizmat | Settings’da holat: `not_configured` \| `connected` \| `error`. UI “Demo ulanish” ni live’da ko‘rsatmasin. |
| Persistensiya | Demo: mavjud localStorage. Live: faqat API; localStorage’da maximal session flag / UI prefs (ixtiyoriy), CRM snapshot saqlanmasin. |

Migratsiya yo‘li (keyinroq, ixtiyoriy mahsulot qarori): admin “demo’dan import” — **explicit** tugma + preview, avtomatik emas.

---

## 4. Taxminiy API sirtlari (provider-agnostik)

### Auth / company

- `POST /v1/auth/login` → session cookie yoki access+refresh
- `POST /v1/auth/logout`
- `POST /v1/auth/forgot-password`, `POST /v1/auth/reset-password`
- `POST /v1/invites`, `POST /v1/invites/:token/accept`
- `GET /v1/me`
- `GET|PATCH /v1/company`

### CRM

- `GET /v1/leads` (filter, cursor pagination)
- `POST /v1/leads`
- `GET|PATCH /v1/leads/:id`
- `POST /v1/leads/assign`
- `POST /v1/leads/:id/notes`
- `GET|POST|PATCH|DELETE /v1/followups`
- `GET /v1/statuses`, admin CRUD statuses

### Calls (HTTP metadata; media alohida)

- `POST /v1/calls` — outbound session yaratish (telephony adapter chaqiradi)
- `GET /v1/calls`, `GET /v1/calls/:id`
- `PATCH /v1/calls/:id/result`
- `GET /v1/calls/:id/recording-url` — short-lived signed URL
- `GET /v1/calls/:id/transcript`
- `GET /v1/calls/:id/analysis`
- `POST /v1/calls/:id/analysis/review` — admin

### Webhooks / jobs (server-only)

- `POST /v1/webhooks/telephony` — imzo tekshiruvi; call status / recording ready
- Worker: `transcribe_call`, `analyse_call`

### Boshqa

- `GET /v1/notifications`, mark read
- `GET /v1/analytics/summary`
- `GET /v1/users`, patch user
- `GET|PUT /v1/company/settings/:section`
- `GET /v1/audit-events` (admin)

**Eslatma:** yuqoridagi telefoniya yo‘llari shartnoma. Aniq provider (Twilio, Telnyx, Exotel, mahalliy SIP gateway, …) tanlanmaguncha “integratsiya tayyor” deb hisoblanmaydi.

---

## 5. Baza modeli (boshlang‘ich Prisma sketch)

Asosiy jadvallar:

- `Company`
- `User`
- `Membership` (companyId, userId, role, status)
- `Invite`
- `Session` / refresh tokens (yoki faqat cookie store)
- `Lead`, `LeadNote`, `LeadActivity` / `LeadStatusEvent`
- `LeadStatusDef` (company scoped)
- `FollowUp`
- `Sale`
- `Call` (lifecycle + result + sellerId + leadId)
- `Recording` (storageKey, duration, channels, readyAt, retentionUntil)
- `Transcript` (status, language, lines JSON)
- `AiAnalysis` (scores, summary, tips, status)
- `Notification` (userId, companyId, …)
- `IntegrationAccount`, `SyncLog`
- `CompanySettings` (JSON sections; secrets encrypted/separate table)
- `AuditEvent`
- `Job` (yoki queue table)

Indekslar: `(companyId, …)` barcha ro‘yxatlar uchun; seller filter uchun `(companyId, sellerId)`.

---

## 6. Bosqichlar 1–9

Har bosqich: vazifalar → bog‘liqlik → qabul mezonlari → testlar → credential ehtiyoji.

### STAGE 1 — Foundation (poydevor) — kod tayyor; DB qismi BLOCKED

**Bog‘liqlik:** STAGE 0.  
**Hujjat:** [`STAGE_1_FOUNDATION.md`](./STAGE_1_FOUNDATION.md).

**Vazifalar:**
- `api/`: Fastify + TS + Prisma + env validatsiya + logging + graceful shutdown
- Schema/migratsiya: Company, User, Membership, Session (token **hash**, expiry, revoke)
- `GET /health/live`, `GET /health/ready`
- `docker-compose.yml` (`salesai_dev` / `salesai_test`, port 5433)
- Auth endpointlari **yo‘q**; frontend live ulanishi **yo‘q**

**Qabul:**
- typecheck/build o‘tadi; live=200; ready DB bilan 200 / uzilganda 503
- Migratsiya test bazasiga qo‘llanadi; Membership unique/FK testlari
- Frontend regressiya o‘tadi

**Credential:** faqat lokal Postgres (Docker yoki native). Pullik xizmat yo‘q.

**Holat:** **PASS** (PostgreSQL 16 + migrate + health ready=200 + 6/6 test).

---

### STAGE 2 — Auth, session (HttpOnly cookie), RBAC, live frontend ulanish — YAKUNLANDI

**Bog‘liqlik:** STAGE 1.  
**Hujjat:** [`STAGE_2_AUTH.md`](./STAGE_2_AUTH.md).

**Qabul qilingan:** `/auth/login|me|logout|csrf`, `/company`, Argon2id, session hash, CSRF double-submit, rate limit, `requireAuth`/`requireRole`, Vite `/api` proxy, `VITE_APP_MODE`, bootstrap:dev.

**Holat:** API vitest 18/18 PASS; browser live admin oqimi + demo regressiya PASS.

---

### STAGE 3 — CRM: leads, notes, status, assign, follow-ups — YAKUNLANDI

**Bog‘liqlik:** STAGE 2.  
**Hujjat:** [`STAGE_3_CRM.md`](./STAGE_3_CRM.md).

**Qabul qilingan:** Lead CRUD + version; status/assignment history transaction; notes; assign/reassign; archive/restore; follow-ups UTC + Tashkent UI; `/leads/board` column counts; live admin/seller CRM pages; demo alohida.

**STAGE 3.1 (shu STAGE ichida):** `Sale` model + `POST /leads/:id/complete-sale` (transaction, idempotency, no float); status/PATCH `won` → `SALE_REQUIRED`; live SaleDialog; admin archive list/restore UI; Kanban drop→API; oxlint 0 warning.

**Holat:** Vitest **33/33 PASS**; browser UI→API→DB (sale, archive/restore, Kanban, seller 390, admin 1440, demo) PASS.

---

### STAGE 4A — Dashboard, seller statistikasi, kalendar — YAKUNLANDI

**Bog‘liqlik:** STAGE 3.1.  
**Hujjat:** [`STAGE_4A_DASHBOARD_CALENDAR.md`](./STAGE_4A_DASHBOARD_CALENDAR.md).

**Qabul qilingan:** Aggregatsiya serverda; Asia/Tashkent yarim ochiq davr; Sale attribution; follow-up kalendar; live FE; telefoniya/AI soxta raqamsiz.

**Holat:** Vitest **41/41 PASS**; browser dashboard/stats/calendar PASS; Pointer DnD **NOT VERIFIED**.

---

### STAGE 4B — Users, settings, notifications, audit — YAKUNLANDI

**Bog‘liqlik:** STAGE 4A.  
**Hujjat:** [`STAGE_4B_SETTINGS_NOTIFICATIONS.md`](./STAGE_4B_SETTINGS_NOTIFICATIONS.md).

**Qabul qilingan:** Company PATCH (admin); users create/role/status + last-admin himoya; temp password + mustChangePassword; profile/password; in-app notifications + assignment/reminder dedupe; audit secretsiz; live FE settings/messages/profile.

**Holat:** Vitest **50/50 PASS**. Invitation/email yo‘q. Meta/SIP/AI/billing `not_configured`.

---

### STAGE 4C — Export (CRM CSV/XLSX/PDF) — YAKUNLANDI (CLOSEOUT)

**Bog‘liqlik:** STAGE 4A/4B.  
**Hujjat:** [`STAGE_4C_EXPORTS.md`](./STAGE_4C_EXPORTS.md).

**Qabul qilingan:** `POST /exports` binary; leads/sales/sellers; calls unavailable; UTF-8 BOM CSV; OOXML XLSX; PDF embedded font; live `LiveExportDialog`; demo client eksport saqlangan; mustChangePassword blok; **>5000 → `EXPORT_LIMIT_EXCEEDED` (faylsiz)**; bo‘sh → `Ma’lumot topilmadi`.

**Holat:** Vitest **61/61 PASS**. Admin/seller browser download + fayl reopen + PDF vizual PASS. Pointer DnD **NOT VERIFIED** (alohida ochiq).

---

### STAGE 5A — Samsung device pilot (tayyorgarlik) — JORIY

**Bog‘liqlik:** STAGE 4C.  
**Hujjat:** [`STAGE_5A_DEVICE_PILOT.md`](./STAGE_5A_DEVICE_PILOT.md).

**Qabul qilingan (kod):** live ruxsatli lead → normalizatsiya + `tel:` dialer; call lifecycle / «Yozilmoqda» / demo ActiveCall live’ga aralashmagan.

**Holat:** Qurilma sinovlari **NOT VERIFIED**. Desktop `tel:` = real qo‘ng‘iroq **emas**.

---

### STAGE 5 — Calls metadata + natija (telefonsiz)

**Bog‘liqlik:** STAGE 3 (+ tavsiya STAGE 4 / 5A).

**Vazifalar:** Call lifecycle + result API (null telephony adapter); result→status; sale record.

**Credential:** yo‘q. Telefoniya sinovi yo‘q. Avtomatik boshlanmaydi.

---

### STAGE 6 — Telefoniya + ikki tomonlama recording

**Bog‘liqlik:** STAGE 5 + provider tanlovi.

**Vazifalar:** Adapter, webhook, object storage, signed URL.

**Credential / xarajat:** **ha** (telefoniya + storage).

---

### STAGE 7 — Transkripsiya (post-call)

**Bog‘liqlik:** STAGE 6.

**Credential / xarajat:** **ha** (STT).

---

### STAGE 8 — AI analysis (post-transcript)

**Bog‘liqlik:** STAGE 7.

**Credential / xarajat:** **ha** (LLM). Post-call only.

---

### STAGE 9 — Analytics, export, hardening + integratsiyalar / production

**Bog‘liqlik:** STAGE 3–8 asosiy ma’lumotlar.

**Vazifalar:** KPI/SQL aggregatsiya; export ruxsati; rate limit; Meta Lead Ads (alohida qaror); monitoring, backup, runbook.

**Credential / xarajat:** Meta app / production HTTPS — kerak bo‘lganda.

---

## 7. Xarajatli sinovlar qachon

| Xizmat | Birinchi bosqich | Eslatma |
|--------|------------------|---------|
| Telefoniya | STAGE 6 | Provider tanlanmaguncha boshlanmaydi |
| Object storage | STAGE 6 | Recording |
| Transkripsiya (STT) | STAGE 7 | |
| AI/LLM | STAGE 8 | Post-call only |
| Meta / ads | STAGE 9 | |
| Email (invite/reset) | STAGE 4 ixtiyoriy | Dev’da console link mumkin |

STAGE 1–5 da pullik tashqi hisob **talab qilinmaydi** (faqat Postgres). Telefoniya/STT/AI — STAGE 6+.

---

## 8. Frontend ulanish strategiyasi (dizaynni buzmasdan)

1. `src/api/` client (fetch wrapper, typed errors).
2. `DemoProvider` yoniga `DataProvider` abstraksiyasi yoki mode switch: demo → mavjud `useDemoStore`; live → React Query/SWR + API.
3. Sahifalar bosqichma-bosqich ko‘chiriladi (avval auth+leads, keyin calls).
4. UI komponentlari va CSS saqlanadi; faqat data source almashadi.
5. Live’da `ResetDemo` / “Demo Admin” tugmalari o‘chiriladi yoki faqat `APP_MODE=demo` build’da.

---

## 9. Keyingi qadam (avtomatik boshlanmaydi)

1. STAGE 5A — Samsung qurilmada jadvalni to‘ldirish (auto-record, ikki tomon audio, fayl path).
2. STAGE 5 — Calls metadata (telefonsiz) — faqat foydalanuvchi so‘raganda.
3. Production checklist: multi-instance rate limit (hozir in-memory).
4. Pointer DnD / DataTransfer — ochiq **NOT VERIFIED** band.
5. Commit/push — faqat foydalanuvchi so‘raganda.

Lokal: API `http://127.0.0.1:3001`, live FE `VITE_APP_MODE=live` `:5173`, demo `:5174`.

---

## 10. Qarorlar / foydalanuvchidan kerak bo‘lishi mumkin bo‘lgan ma’lumot

**Yopilgan:** API = `api/`; auth = HttpOnly cookie (STAGE 2); lokal Postgres 16 o‘rnatilgan.

**Keyinroq:**
1. API hosting (Railway / Render / Fly / boshqa)
2. Production domen / same-origin proxy
3. Telefoniya / STT / LLM providerlari (STAGE 6–8)
