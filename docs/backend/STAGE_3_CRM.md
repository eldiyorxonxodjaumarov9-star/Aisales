# STAGE 3 — CRM leads, notes, assign, follow-ups (+ STAGE 3.1)

**Sana:** 2026-11-13  
**Repo:** `D:\AI SALES\frontend` (Aisales)  
**API:** `http://127.0.0.1:3001`  
**Chegara:** Dashboard / eksport / kalendar / bildirishnomalar / telefoniya / AI — STAGE 4+. Commit/push/deploy qilinmagan. STAGE 4 avtomatik boshlanmaydi.

---

## 1. Modellar / migratsiya

Migratsiyalar:
- `api/prisma/migrations/20261113150000_crm_leads`
- `api/prisma/migrations/20261113170000_crm_sales` (**STAGE 3.1**)

Qo‘llangan: `salesai_dev`, `salesai_test` (reset/drop yo‘q).

| Model | Maqsad |
|-------|--------|
| `Lead` | companyId, phone + phoneNormalized, source, product, status, score, sellerId, version, archivedAt |
| `LeadStatusHistory` | from/to status, changedById, companyId |
| `LeadAssignmentHistory` | from/to seller, assignedById, companyId |
| `LeadNote` | text, authorId, companyId + leadId |
| `FollowUp` | dueAt **UTC**, kind, status OPEN\|DONE\|CANCELLED, sellerId |
| `Sale` | **STAGE 3.1** — `amountSom` BigInt (butun so‘m), payment enum, unique `leadId`, optional unique `idempotencyKey` |

**Telefon:** display saqlanadi; solishtirish `phoneNormalized`. Faol leadlar uchun partial unique — `409 PHONE_EXISTS`.

**Optimistic concurrency:** `Lead.version`; conflict → `409 VERSION_CONFLICT`.

**Archive:** admin `archivedAt`; ochiq follow-uplar CANCELLED (tarix saqlanadi). Tiklashda telefon to‘qnashuvi. Seller `archived=1` ro‘yxatiga `403`.

---

## 2. Endpointlar va ruxsatlar

| Method | Path | Rol |
|--------|------|-----|
| GET | `/leads` | auth; seller faqat o‘z sellerId; `archived=1` faqat ADMIN |
| GET | `/leads/counts` | auth; scope’dagi status count |
| GET | `/leads/board` | auth; ustun bo‘yicha limit + total/hasMore |
| GET | `/leads/:id` | auth; seller faqat assigned; sale include |
| POST | `/leads` | ADMIN + CSRF |
| PATCH | `/leads/:id` | ADMIN (maydonlar); seller faqat status yo‘li; `won` → `SALE_REQUIRED` |
| POST | `/leads/:id/status` | auth + CSRF + version; **`won` taqiqlangan** → `SALE_REQUIRED` |
| POST | `/leads/:id/complete-sale` | **STAGE 3.1** auth + CSRF; Sale+won+history bitta transaction; idempotency |
| POST | `/leads/assign` | ADMIN + CSRF |
| POST | `/leads/:id/archive` / `restore` | ADMIN + CSRF |
| GET/POST | `/leads/:id/notes` | auth (scope) + CSRF on POST |
| GET | `/leads/:id/history` | auth |
| GET/POST | `/follow-ups` | auth |
| PATCH | `/follow-ups/:id` | auth |
| POST | `/follow-ups/:id/complete\|cancel\|reopen` | auth |
| GET | `/sellers/active` | auth |

Mijoz yuborgan `companyId` / `role` / `authorId` e’tiborga olinmaydi.

### Sotuvni yakunlash (STAGE 3.1)

- Body: `version`, `product`, `amountSom` (int yoki raqamli string), `payment` (`paid`\|`partial`\|`pending`), `note?`, `idempotencyKey?`
- Pul **float emas** — Prisma `BigInt` so‘m.
- Muvaffaqiyat: `201` + `{ sale, lead, replayed:false }`
- Qayta urinish / mavjud sale: `200` + `replayed:true` (tarix takrorlanmaydi)
- Eski `version`: `409 VERSION_CONFLICT`
- Boshqa company lead: `404`

---

## 3. Status, assignment, archive, vaqt

- Status kalitlari: `new`, `contacted`, `interested`, `offer`, `won`, `lost`, `followup`
- Status/biriktirish + history bitta transaction
- `won` faqat `complete-sale` orqali
- `dueAt` UTC; UI Asia/Tashkent; `overdue`/`dueToday` faqat `OPEN`

---

## 4. Demo / live

- Demo: `VITE_APP_MODE` default — DemoProvider + localStorage; API’ga yozilmaydi
- Live: `VITE_APP_MODE=live` + Vite `/api` proxy → `:3001`
- Live CRM: `/admin/leads`, `/admin/leads/:id`, `/seller/leads`, `/seller/leads/:id`
- **STAGE 3.1 UI:** `SaleDialog` → `POST /leads/:id/complete-sale`; admin Arxiv filter + archive/restore menyu/detail; Kanban drop/`onStatus` → status API (won → sale dialog); xatoda dialog ochiq qoladi; board conflict’da optimistic rollback

---

## 5. Test natijalari

| Tekshiruv | Natija |
|-----------|--------|
| API vitest (health + schema + auth + crm) | **33 passed / 0 failed / 0 skipped** |
| CRM real DB (15) | PASS (+ complete-sale idempotency/conflict/scope, archived list admin-only) |
| Auth STAGE 2 regressiya (12) | PASS |
| Health/schema STAGE 1 (6) | PASS |
| Frontend `tsc -b` (build ichida) | PASS |
| Frontend `oxlint` | **0 error / 0 warning** (hook Context’ga ajratildi; shell `setTimeout(0)`) |
| Frontend `npm run build` | PASS |
| API `tsc` / `npm run build` | PASS |

### Tekshiruv turlari (alohida)

| Tur | Natija |
|-----|--------|
| **Mock** | Demo mode localStorage — API yozilmaydi; demo admin dashboard regressiya PASS (`:5174`) |
| **API-only (real Postgres)** | Vitest inject + lokal smoke script: sale/archive/kanban/seller 403 — PASS |
| **Browser UI → API → DB** | Cursor Browser live `:5173` — quyida |

### Browser UI → API → DB (STAGE 3.1)

- Admin login → **Sotuvni yakunlash** dialog: miqdor `0` → validatsiya, dialog yopilmaydi → `1,750,000` saqlash → status **Sotib oldi**; refreshdan keyin saqlangan
- Admin **Arxivlash** → `Arxiv` filterda topish → **Tiklash** → arxiv ro‘yxati 0
- Kanban: kartani bosqich o‘zgartirish (chevron / `onStatus` = drop handler bilan bir xil API) → ustun count yangilandi; refreshdan keyin yangi ustunda qoldi
- Seller 390px: o‘z lead detail, izoh tarixi, **Sotuvni yakunlash** tugmasi; archive API 403 (API smoke)
- Admin 1440px Kanban layout PASS
- Demo admin `:5174` asosiy oqim regressiya PASS

---

## 6. Oxlint (STAGE 3.1)

Oldingi 2 warning sababi va tuzatish:
1. **`react-hooks/rules-of-hooks` / fast-refresh** — `useLiveDialogs` komponent faylida edi → `LiveCrmDialogsContext.ts`
2. **`react/no-set-state-in-effect`** — `LiveCrmShell` effect ichida sync `setLoading` → `setTimeout(0)` orqali yuklash

Qoidalar o‘chirilmadi; warning limit oshirilmadi.

---

## 7. Qolgan cheklovlar

- In-memory login rate limit — production checklist
- Dashboard / calls / export / calendar / notifications / settings — **STAGE 4**
- Qo‘ng‘iroqlar / recording — **STAGE 5–6**
- To‘lov / hisob-faktura / alohida savdo moduli — qo‘shilmagan (faqat sale close)
- Brauzerda HTML5 pointer DnD avtomatik sinovi DataTransfer cheklovi bilan cheklangan; drop → `onStatus` → API yo‘li chevron bilan tasdiqlandi

---

## 8. STAGE 3 / 3.1 yakuni

**CRM API + live UI + sale/archive/Kanban STAGE 3.1 PASS.** Keyingi: STAGE 4 — avtomatik boshlanmaydi.
