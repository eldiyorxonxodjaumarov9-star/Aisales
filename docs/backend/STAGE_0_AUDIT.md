# STAGE 0 — Mavjud kod auditi

**Sana:** 2026-11-13  
**Maqsad:** Backend integratsiyasidan oldin amaldagi frontend holatini dalillar bilan qayd etish.  
**Chegara:** Ushbu bosqichda faqat audit; frontend biznes kodi o‘zgartirilmagan, paket o‘rnatilmagan, baza yaratilmagan, commit/push/deploy qilinmagan.

---

## 1. Workspace va repository

| Joy | Holat |
|-----|--------|
| Parent papka | `D:\AI SALES` — dizayn SVG to‘plami (`01_Admin_Desktop` … `05_Admin_Mobile`, `source`, `previews`, `README_UZ.md`). **Git repo emas.** |
| Git root / GitHub repo | `D:\AI SALES\frontend` → https://github.com/eldiyorxonxodjaumarov9-star/Aisales |
| Branch | `main` (`293f7e0` = `origin/main`) |
| Remote | `origin` = `https://github.com/eldiyorxonxodjaumarov9-star/Aisales.git` |
| Working tree | Toza (untracked faqat ignore: `.env.local`, `.vercel/`, `dist/`) |
| AGENTS.md | **Yo‘q** (frontend repo ichida topilmadi) |
| Live frontend | https://aisales-iota.vercel.app (Vercel Vite SPA; backend yo‘q) |

**Xulosa:** Backend ishlari uchun repository root — `frontend` (Aisales). Parent `D:\AI SALES` dizayn artefaktlari; ular GitHub’ga kiritilmagan va backend rejasiga kiritilmasligi kerak.

---

## 2. Amaldagi stack

| Qatlam | Texnologiya |
|--------|-------------|
| UI | React 19.2 + TypeScript ~6.0 (strict project refs) |
| Bundler | Vite 8.3 |
| Routing | react-router-dom 7 (`BrowserRouter`, nested routes, `React.lazy`) |
| Lint | oxlint (`npm run lint`) |
| Persistensiya | Brauzer `localStorage` kaliti `salesai-demo-state` (`DEMO_VERSION = 4`) |
| Deploy | Vercel (`vercel.json`: Vite, `npm ci`, `npm run build`, `dist`, SPA rewrite) |
| Backend / API / DB | **Yo‘q** |
| Tashqi xizmatlar | **Yo‘q** (Meta, SIP, AI, email, Telegram — faqat UI/demo) |

`package.json` scripts: `dev`, `build` (= `tsc -b && vite build`), `lint`, `preview`. Alohida `typecheck` scripti yo‘q; typecheck `npx tsc -b` yoki `build` ichida.

---

## 3. Route xaritasi

### Auth (guard yo‘q)

| Path | Sahifa | Ma’lumot manbasi |
|------|--------|------------------|
| `/` | Rolga qarab redirect | `session` |
| `/login` | Login | Seed sellers + `actions.login` |
| `/reset-password` | Parol tiklash | Faqat UI delay; email yuborilmaydi |
| `/invite?email=` | Taklif qabul | `actions.acceptInvite` (parol saqlanmaydi) |

### Admin (`Guard role="admin"` + `AdminLayout`)

| Path | Sahifa |
|------|--------|
| `/admin` | Dashboard |
| `/admin/leads`, `/admin/leads/:id` | Leadlar / tafsilot |
| `/admin/calls`, `/admin/calls/:id` | Qo‘ng‘iroqlar / AI tahlil |
| `/admin/sellers`, `/admin/sellers/:id` | Sotuvchilar / profil |
| `/admin/ai` | AI analitika |
| `/admin/ads` | Reklamalar (campaign seed) |
| `/admin/integrations`, `/admin/integrations/meta` | Integratsiyalar (demo toggle/sync) |
| `/admin/reports` | Hisobotlar |
| `/admin/calendar` | Kalendar (follow-up) |
| `/admin/messages` | Xabarlar UI |
| `/admin/settings/:section` | Sozlamalar |
| `/admin/states` | Tizim holatlari (UI katalog) |

### Sotuvchi (`Guard role="seller"`)

| Path | Sahifa |
|------|--------|
| `/seller` | Home |
| `/seller/leads`, `/seller/leads/:id` | Leadlarim / tafsilot |
| `/seller/call/:leadId` | ActiveCall (layout tashqarida) |
| `/seller/result/:callId` | CallResult |
| `/seller/followups`, `/new`, `/:fid` | Follow-up |
| `/seller/coach/:callId` | AI Coach |
| `/seller/calls` | Call history |
| `/seller/transcript/:callId` | Transcript + audio player |
| `/seller/stats` | Statistika |
| `/seller/profile` | Profil |

**Guard:** sessiyada `userId` sellers ro‘yxatida bo‘lishi kerak; rol mos kelmasa `Denied`. Server-side auth yo‘q.

---

## 4. Demo store va localStorage

**Fayllar:** `src/store/store.ts`, `DemoProvider.tsx`, `seed.ts`, `types.ts`, `analysis.ts`, `metrics.ts`.

**Yuklash:** `localStorage.getItem('salesai-demo-state')` → `version === 4` bo‘lsa restore, aks holda `createSeed()`.

**Yozish:** har `state` o‘zgarishida ~150 ms debounce bilan to‘liq `DemoState` JSON saqlanadi (session ham shu obyekt ichida).

**Seed hajmi (taxminiy):** ~120 lead, bir necha o‘nlab call/follow-up/sale, 8 foydalanuvchi (1 admin + 6 active seller + 1 invited), 4 campaign, integratsiya va sync log demo yozuvlari.

**Muhim actionlar (barchasi sinxron, in-memory mutate):**

- Auth: `login`, `logout`, `acceptInvite`, `resetDemo`
- CRM: `addLead`, `updateLead`, `setLeadStatus`, `assignLeads`, `addNote`
- Follow-up: `addFollowup`, `updateFollowup`, `toggleFollowupDone`, `deleteFollowup`
- Call: `createCall`, `saveCallResult`, `reviewSummary`
- Sale: `addSale`
- Notifications: `markNotification`, `markAllRead`, `deleteNotification`
- Integrations: `setIntegration`, `syncIntegration` (random demo lead yaratadi)
- Settings / statuses / sellers: `updateSettings`, status CRUD, `inviteSeller`, `updateSeller`, …

**“AI”:** `saveCallResult` → `aiStatus: 'queued'` → ~4.5 s `setTimeout` → `buildAnalysis()` (seed template + RNG). Tashqi model chaqirilmaydi.

**Audio:** `src/lib/audio.ts` — lokal sintetik WAV blob URL. Haqiqiy recording yo‘q.

**Eksport:** `src/lib/export.ts` dynamic import; brauzerda CSV/XLSX/PDF generatsiya.

---

## 5. Ma’lumot turlari (hozirgi model)

`DemoState` ichida:

- `sellers[]` — foydalanuvchi + rol (`admin` \| `seller`), status (`active` \| `invited` \| `blocked`)
- `leads[]` — manba, kampaniya, sellerId, status, score, notes[], history[]
- `calls[]` — leadId, sellerId, duration, result, aiStatus, analysis \| null, reviewedSummary?
- `followups[]`, `sales[]`, `campaigns[]`, `statuses[]`
- `notifications[]` — **userId/tenant yo‘q** (global ro‘yxat)
- `integrations[]`, `syncLog[]`
- `settings` — company, kpi, ai, telephony, notifications prefs, roles matrix, billing, security, meta
- `range`, `session: { role, userId } | null`

**Yo‘q / yetishmayotgan maydonlar (backend uchun):**

- `companyId` / workspace / multi-tenant
- Parol hash, session token, refresh, invite token
- Call recording URL / storage key / ikki tomonlama media
- Transcript job status (faqat tayyor `Analysis.transcript`)
- Audit log jadvali (faqat lead `history` stringlari)
- Haqiqiy notification recipient
- Soft-delete, pagination cursor, optimistic concurrency

---

## 6. Demo vs real — nima ishlaydi

| Qism | Holat | Dalil |
|------|--------|--------|
| Login / sessya | **Demo** | Parol tekshirilmaydi; session localStorage ichida |
| Rol guard (admin/seller route) | **UI-real** | Faqat client `Guard` |
| Lead CRUD, status, assign | **Demo persist** | localStorage |
| Follow-up / notes / sales | **Demo persist** | localStorage |
| Kanban / filtr / KPI | **Demo hisob** | `metrics.ts` client-side |
| Qo‘ng‘iroq | **Simulyatsiya** | ActiveCall timer; “audio yozilmaydi” |
| Call result → status map | **Demo biznes qoida** | `RESULT_TO_STATUS` |
| AI Coach / transcript | **Tayyor shablon** | `buildAnalysis` |
| Audio player | **Sintetik WAV** | `sampleAudioUrl` |
| CSV/XLSX/PDF eksport | **Client-side real fayl** | Backend emas |
| Meta/Instagram sync | **Demo** | Random lead + syncLog |
| Telefoniya sozlamalari | **UI draft** | `tokenSet` boolean; provider bo‘sh |
| Rollar sozlamasi | **UI only** | `settings.roles` saqlanadi, lekin `settings.roles` bo‘yicha runtime enforcement topilmadi |
| Parol tiklash / billing PDF | **Demo matn** | Xabar/to‘lov yo‘q |
| Multi-company izolyatsiya | **Yo‘q** | Bitta seed “Demo Company” |

---

## 7. Ruxsatlar: admin vs sotuvchi (amaldagi kod)

### Admin

- Barcha lead, call, seller, campaign, hisobot, sozlamalar, eksport, integratsiya UI.
- Bildirishnomalar — butun `notifications` massivi (filtrlash yo‘q).
- `settings.roles` matritsasi o‘zgartiriladi, lekin boshqa sahifalar uni o‘qimaydi.

### Sotuvchi (UI filtrlash)

- Leadlar: `l.sellerId === me.id` (ro‘yxat, home, follow-up form).
- Lead detail: `lead.sellerId !== me.id` → denied.
- Calls / follow-ups / stats: o‘z `sellerId` bo‘yicha filter.
- **Bo‘shliqlar (audit topilmasi):**
  - `ActiveCall` lead ownership tekshirmaydi (boshqa seller leadId URL orqali ochilishi mumkin).
  - `CallResult`, `AiCoach`, `Transcript` call.sellerId ni majburiy tekshirmaydi.
  - Notifications seller layout’da alohida scoped emas (seller layout’da notification panel asosan yo‘q; admin’da global).
  - Eksport tugmalari faqat admin UI’da; `roles.export` serverda emas.

### Multi-tenant

Hozir **bir kompaniya**. Kompaniyalar aralashmasligi uchun backendda har queryda `companyId` majburiy bo‘lishi kerak (STAGE planida).

---

## 8. Sahifa → manba → kerakli API → model → ruxsat

Qisqa xarita (to‘liqroq API shartnomasi `IMPLEMENTATION_PLAN.md`da).

| Sahifa / oqim | Hozirgi manba | Kerakli API (taxminiy) | Baza modeli | Ruxsat |
|---------------|---------------|------------------------|-------------|--------|
| Login | seed sellers | `POST /auth/login` | User, Session, CompanyMember | public → JWT/cookie |
| Reset password | UI only | `POST /auth/forgot`, `POST /auth/reset` | PasswordResetToken | public |
| Invite accept | local sellers | `POST /auth/invites/:token/accept` | Invite, User, Membership | invite token |
| Admin dashboard | metrics(state) | `GET /analytics/summary` | Lead, Call, Sale aggregates | admin |
| Lead list/Kanban | state.leads | `GET/POST /leads`, `PATCH /leads/:id` | Lead, LeadStatusHistory | admin: all; seller: assigned |
| Lead detail + notes | lead.notes/history | `POST /leads/:id/notes` | Note, Activity | same |
| Assign | assignLeads | `POST /leads/assign` | LeadAssignment | admin |
| Follow-up | followups | CRUD `/followups` | FollowUp | own / admin all |
| Active call | local timer | `POST /calls` + telephony session* | Call | seller own lead |
| Call result | saveCallResult | `PATCH /calls/:id/result` | Call, Lead status | call owner |
| Recording | yo‘q | webhook/storage* | Recording | company scoped |
| Transcript / AI | buildAnalysis | jobs + `GET /calls/:id/analysis` | Transcript, AnalysisJob | own / admin |
| Sellers | sellers[] | `/users`, `/invites` | User, Membership | admin |
| Settings company | settings.company | `PATCH /company` | Company | admin |
| Roles | settings.roles UI | `PUT /company/roles` | RolePolicy | admin |
| Telephony settings | settings.telephony | `PUT /company/telephony` (secrets serverda) | TelephonyConfig | admin |
| Notifications | global array | `GET /notifications` | Notification (userId) | recipient |
| Integrations Meta | syncIntegration | OAuth + webhook* | Integration, SyncLog | admin |
| Export | client export | `GET /exports?...` yoki client+API data | — | admin (yoki policy) |
| Audit | lead.history only | append-only log | AuditEvent | admin read |

\*Telefoniya/transkripsiya/AI — hali provider tanlanmagan; API shartnoma placeholder, haqiqiy integratsiya emas.

---

## 9. Domain bo‘yicha hisob (majburiy qamrov)

### Kompaniya / workspace

- Hozir: `settings.company` bitta obyekt.
- Kerak: `Company` jadvali; barcha business entity `companyId` FK; subdomain/slug ixtiyoriy.

### Foydalanuvchi va rol

- Hozir: `Seller` tipida aralashgan user+role.
- Kerak: `User` (global identity) + `Membership(companyId, userId, role, status)`; kelajakda `manager` roli ochiq qoldirilishi mumkin.

### Lead, assign, status tarixi

- Hozir: `lead.history[]` embedded; status string.
- Kerak: `Lead`, `LeadStatusDef` (company scoped), `LeadStatusEvent`, `LeadAssignmentEvent`.

### Izoh va follow-up

- Notes lead ichida; follow-up alohida massiv.
- Kerak: `Note`, `FollowUp` jadvallari; seller faqat o‘z leadlariga.

### Qo‘ng‘iroq va natija

- Hozir: createCall + saveCallResult.
- Kerak: Call lifecycle (`initiated` → `ringing` → `in_progress` → `completed` / `failed`) + `CallResult`.

### Recording, transcript, AI analysis

- Hozir: analysis nested; recording yo‘q.
- Kerak: `Recording` (storage URI, channels, retention), `Transcript` (lines + job), `AiAnalysis` (scores, tips, summary); post-call async worker.

### Notification, settings, audit

- Notification: `userId` + kind + readAt.
- Settings: company sections; secrets never to client.
- Audit: kim, nima, qachon, entity ref, diff/metadata.

---

## 10. Typecheck / lint / build (STAGE 0 natijasi)

Ishga tushirilgan: `D:\AI SALES\frontend`, 2026-11-13.

| Buyruq | Exit | Izoh |
|--------|------|------|
| `npx tsc -b` | **0** | Xato yo‘q |
| `npm run lint` (oxlint) | **0** | Ogohlantirish yo‘q |
| `npm run build` | **0** | Vite build muvaffaqiyatli |

**Mavjud holat:** frontend clean build.  
**Yangi holat:** backend kod yo‘q — yangi typecheck/lint xatolari hali paydo bo‘lmagan.  
**STAGE 0 da tuzatilmagan:** unrelated hech narsa (talabga muvofiq).

Eslatma: `npm warn Unknown env config "devdir"` muhit ogohlantirishi; buildni buzmaydi.

---

## 11. Xavfsizlik audit (qisqa)

- Frontendda API kalitlari yo‘q (kutilganidek).
- `.env.local` mavjud (Vercel CLI OIDC); `.gitignore`da `.env*` — **commit qilinmagan**. Qiymatlar hujjatga chiqarilmaydi.
- Demo email/telefonlar seed ichida; real PII emas.
- Parollar saqlanmaydi (demo). Live rejimda hash + httpOnly session kerak.

---

## 12. STAGE 0 xulosasi

Frontend — to‘liq ishlaydigan **single-tenant demo SPA**. Biznes oqimlar UI darajasida boy; persistensiya va “AI/telefoniya” — lokal simulyatsiya. Backend yo‘qligi sababli yakuniy maqsad (haqiqiy login → CRM → platforma qo‘ng‘irog‘i → recording → transcript → AI → statistika) uchun yangi API + Postgres + asinxron job qatlami kerak. Mavjud Vite React ilovasini saqlab, demo store ustiga `live` API client qo‘shish mumkin; demo ma’lumot production DB’ga avtomatik ko‘chmasligi shart.

Keyingi hujjat: [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md).
