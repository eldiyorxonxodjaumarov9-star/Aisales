# STAGE 2 — Auth, session, RBAC

**Sana:** 2026-11-13  
**Repo:** `D:\AI SALES\frontend` (Aisales)  
**API:** `http://127.0.0.1:3001`  
**Chegara:** CRM/lead CRUD yo‘q (STAGE 3). Commit/push/deploy qilinmagan.

---

## 1. Endpointlar

| Method | Path | Auth | Tavsif |
|--------|------|------|--------|
| `GET` | `/auth/csrf` | public | CSRF cookie + `{ csrfToken }` |
| `POST` | `/auth/login` | CSRF | Email/parol; ixtiyoriy `companyId` |
| `GET` | `/auth/me` | session | User + company + role (Membership’dan) |
| `POST` | `/auth/logout` | session + CSRF | Session revoke + cookie clear |
| `POST` | `/auth/select-company` | session + CSRF | Faol membership bo‘yicha kompaniya almashtirish |
| `GET` | `/auth/admin-check` | ADMIN | RBAC smoke |
| `GET` | `/company` | session | Faqat sessiya kompaniyasi |

Login xatolari: umumiy `INVALID_CREDENTIALS` (user enumeration yo‘q).  
Bir nechta membership: `409 COMPANY_SELECTION_REQUIRED` + kompaniyalar ro‘yxati.

---

## 2. Sessiya va ruxsat modeli

- Parol: **Argon2id** (`argon2` paketi).
- Session token: 32 bayt random → cookie; DB’da faqat **SHA-256 hash**.
- Cookie: HttpOnly, `Path=/`, `SameSite` (default `lax`), `Secure` prod’da default true / lokal `COOKIE_SECURE=false`.
- CSRF: double-submit (`salesai_csrf` cookie + `X-CSRF-Token` header) — state-changing so‘rovlar uchun.
- Rate limit: IP+email, xotira ichida (`LOGIN_RATE_LIMIT` / `LOGIN_RATE_WINDOW_MS`).
- Rol: faqat `Membership.role` (`ADMIN` \| `SELLER`); client `role`/`companyId` ishonchsiz.
- Membership `BLOCKED`/`INVITED`: sessiya rad etiladi.
- Guardlar: `requireAuth`, `requireRole(...)`.

---

## 3. Demo / live ishga tushirish

### Demo (default)

```bash
# repo root — VITE_APP_MODE o‘rnatilmasa demo
npm run dev
```

DemoProvider + localStorage; Demo Admin / Demo Sotuvchi tugmalari saqlangan.

### Live (lokal)

1. API: `cd api && npm run dev` (yoki `npm start` after build) → `:3001`
2. Bootstrap (bir marta): `api/.bootstrap.local.json` (namuna: `.bootstrap.local.example.json`) → `npm run bootstrap:dev`  
   - Production’da bloklangan; mavjud parol/rol `forceResetPasswords` bo‘lmasa o‘zgarmaydi.
3. Frontend:

```bash
# repo root
set VITE_APP_MODE=live
npm run dev
```

Vite proxy: `/api` → `http://127.0.0.1:3001` (same-origin cookie).

Live UI: login → `/auth/me` bilan restore; CRM sahifalarida **“Hali ulanmagan”** (demo ma’lumot ko‘rsatilmaydi).

### Production cookie/CORS (reja, hozir o‘zgartirilmagan)

- Same-origin reverse proxy (`https://app.../api` → API) **tavsiya**.
- Aks holda sibling domen + `SameSite=None; Secure` + aniq `CORS_ORIGINS` (wildcard + credentials yo‘q).
- CSRF double-submit saqlanadi; CORS CSRF o‘rnini bosmaydi.

---

## 4. Env nomlari (secret qiymatlarsiz)

**API (`api/.env`):**  
`DATABASE_URL`, `TEST_DATABASE_URL`, `CORS_ORIGINS`, `SESSION_COOKIE_NAME`, `CSRF_COOKIE_NAME`, `SESSION_TTL_HOURS`, `COOKIE_SECURE`, `COOKIE_SAME_SITE`, `LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_MS`, `ALLOW_DEV_BOOTSTRAP`

**Frontend:**  
`VITE_APP_MODE=demo|live`, ixtiyoriy `VITE_API_BASE=/api`  
Hech qanday DB/session secret `VITE_*` ga kirmaydi.

---

## 5. Test natijalari

| Tekshiruv | Natija |
|-----------|--------|
| API vitest (health + schema + auth) | **18 passed / 0 failed / 0 skipped** |
| Login / wrong password / unknown user | PASS |
| `/me` sessiyasiz 401; sessiya bilan 200 | PASS |
| Expired / revoked session | PASS |
| Logout keyin eski token | PASS |
| Seller → admin-check 403 | PASS |
| Soxta role/companyId | PASS |
| Boshqa kompaniya | PASS |
| Membership blocked | PASS |
| CSRF + rate limit | PASS |
| Cookie HttpOnly / SameSite | PASS |
| Frontend `tsc` / lint / build | PASS |
| Browser live: admin login, refresh, CRM “Hali ulanmagan”, admin→seller denied | PASS (qisman; batafsil quyida) |
| Vite `/api` proxy login/me | PASS |
| Demo rejim regressiya | PASS (default build demo; LiveLogin alohida chunk) |

### Browser UI → API → DB (amalda)

- Live login sahifasi (`Live rejim · HttpOnly cookie`) ochildi.
- Admin login (proxy + cookie) → `/admin` “Live sessiya faol”.
- Refreshdan keyin sessiya saqlanib qoldi.
- `/admin/leads` → “Hali ulanmagan”.
- `/seller` admin sifatida → “Ruxsat cheklangan”.
- Noto‘g‘ri parol → 401.
- Chiqish tugmasi: sessiya serverda bekor (keyin `/auth/me` 401); UI navigatsiyasi bir marta kechikdi — logout API ishlaydi, frontend navigate qayta tekshirilishi mumkin.

### Qolgan cheklovlar

- CRM ma’lumotlari yo‘q (STAGE 3).
- In-memory rate limit (multi-instance’da ulashilmaydi).
- Parol tiklash / public registration yo‘q.
- Seller to‘liq UI login oqimi brauzerda qisqa qoldi (API testlarda seller PASS).
- 390px live layout smoke: seller-nav + login form responsive (AuthShell); alohida screenshot majburiy emas deb qoldirilgan bo‘lsa, keyingi iteratsiyada qayta olinadi.
- Bootstrap parollari faqat lokal gitignore faylda; chatga chiqarilmaydi.

---

## 6. STAGE 2 yakuni

**Auth/session + company isolation + CSRF/rate limit asosan PASS.**  
Keyingi: STAGE 3 CRM (leads, notes, follow-ups) — avtomatik boshlanmaydi.
