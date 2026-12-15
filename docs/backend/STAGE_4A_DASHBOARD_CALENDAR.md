# STAGE 4A — Dashboard, seller statistikasi, kalendar

**Sana:** 2026-11-13  
**Repo:** `D:\AI SALES\frontend`  
**API:** `http://127.0.0.1:3001`  
**Chegara:** 4B (users/settings/notifications), 4C, telefoniya, AI, commit/push/deploy — yo‘q.

---

## 1. Ko‘rsatkichlar jadvali

| Ko‘rsatkich | Manba | Formula | Sana maydoni | Arxiv | Role scope |
|-------------|-------|---------|--------------|-------|------------|
| Yangi leadlar | `Lead` | `COUNT(*)` | `Lead.createdAt ∈ [from, to)` | Yaratilish voqeasi — keyin arxivlanganlar **ham** | Admin: company; Seller: `sellerId = me` |
| Joriy status taqsimoti | `Lead` | `GROUP BY status` (snapshot) | — | Faqat `archivedAt IS NULL` | Admin / seller assigned |
| Yakunlangan sotuvlar | `Sale` | `COUNT(*)` | `Sale.createdAt ∈ [from, to)` | Sale o‘chirilmaydi | Admin: company; Seller: `Sale.sellerId = me` |
| Savdo summasi | `Sale.amountSom` | `SUM` (BigInt) | `Sale.createdAt ∈ [from, to)` | Shu | Shu; UI: **“Savdo summasi”** |
| Davr konversiyasi | Sale + Lead | `salesCount / newLeads * 100`; `newLeads=0` → `0` | Sales vs leads created | Yuqoridagidek | Shu |
| Lost (davr) | `LeadStatusHistory` | `toStatus='lost'` | `createdAt ∈ [from, to)` | Tarix saqlanadi | Company / seller’s leads |
| Ochiq / bugun / kechikkan FU | `FollowUp` OPEN | Point-in-time | `dueAt` (Tashkent) | Arxiv → CANCELLED; restore **avto OPEN qilmaydi** | Non-archived lead; seller assigned |
| Sotuvchi kesimi | `Sale` + `Lead` | Per `Sale.sellerId` / lead assignee | Yuqoridagidek | Shu | Faqat admin |
| Qo‘ng‘iroq / AI | — | Ulanmagan | — | — | Soxta raqam yo‘q |

**Davr:** `from`/`to` = `YYYY-MM-DD` (Asia/Tashkent). Yarim ochiq `[startOf(from), startOf(to+1))`. Maks **366** kun. UTC saqlash.

**Joriy status ≠ tarixiy konversiya.**

---

## 2. Sotuv tarixi / attribution

| Qoida | Holat |
|-------|--------|
| `@@unique(leadId)` | Qayta complete-sale → `replayed`; ikki marta sanilmaydi |
| Attribution | `Sale.sellerId` yopish paytida; **reassignment o‘zgartirmaydi** |
| Arxiv | Sale saqlanadi |
| Index | `(companyId, sellerId, createdAt)` migratsiya `20261113180000_sale_seller_index` |
| Taxminiy tarix | Yaratilmagan |

---

## 3. Endpointlar

| Method | Path | Rol |
|--------|------|-----|
| GET | `/dashboard/admin?from&to` | ADMIN |
| GET | `/dashboard/seller?from&to` | SELLER (self only; spoofed sellerId ignored) |
| GET | `/follow-ups?from&to&sellerId&includeLead=1` | auth; seller scoped |

Javobda `telephony` / `ai` / `aiSkills`: `{ connected: false, message: "…" }`.

---

## 4. Frontend (live)

- `/admin` → `LiveAdminDashboard` (davr filtri, KPI, series, sellers, status snapshot)
- `/admin/calendar` → `LiveAdminCalendar`
- `/seller/stats` → `LiveSellerStats`
- Demo (`:5174`) o‘zgarishsiz localStorage

---

## 5. Test / QA dalillari

### Real DB (Vitest)

| Suite | Natija |
|-------|--------|
| `dashboard.test.ts` | **8 passed** (izolyatsiya, RBAC, BigInt, boundary, empty, reassignment attribution, archive/CANCELLED) |
| Auth + CRM + health/schema | **33 passed** |
| **Jami API** | **41 passed / 0 failed / 0 skipped** |

### Browser (Cursor, live `:5173`)

- Admin dashboard: Yangi leadlar / Sotuvlar / **Savdo summasi** / konversiya / telefoniya banner
- Seller `/seller/stats`: shaxsiy KPI + savdo summasi
- Follow-up yaratish → kalendarda **1 ta vazifa** → complete → dashboard `followUpsOpen=0`
- Demo admin `:5174` regressiya
- 1440px admin dashboard

### Pointer DnD (STAGE 3.1 qoldiq)

**NOT VERIFIED** — haqiqiy mouse/pointer drag avtomatik sinovdan o‘tkazilmadi (chevron/`onStatus` API yo‘li oldin tasdiqlangan; u pointer sinovi deb yozilmagan).

---

## 6. Lint / build

- FE `tsc -b`: PASS  
- oxlint: 0 error (calendar memo warninglar tozalandi / qolganlari no-blocking)  
- FE build: PASS  
- API typecheck + build: PASS  

---

## 7. Qolgan kamchiliklar

- 4B: users/invite/settings/notifications/audit  
- Telefoniya / AI KPI  
- Kalendar oy ko‘rinishi (hafta yetarli)  
- Dashboard cache invalidation lead/sale dan keyin to‘liq avtomatik emas (range/reload/`tick`)  
- Pointer Kanban DnD: NOT VERIFIED  
