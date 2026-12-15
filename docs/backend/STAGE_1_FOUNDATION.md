# STAGE 1 — Backend foundation

**Sana:** 2026-11-13 (yangilangan: PostgreSQL blocker yechildi)  
**Repo root:** `D:\AI SALES\frontend` (GitHub Aisales)  
**Papka:** `api/`  
**Chegara:** lokal development/test. Auth/login/me/company endpointlari **yo‘q** (STAGE 2). Commit/push/deploy qilinmagan.

---

## 1. Yaratilgan tuzilma

```
api/
  package.json              # alohida npm paket + package-lock.json
  tsconfig.json
  tsconfig.build.json
  vitest.config.ts
  docker-compose.yml        # ixtiyoriy Docker yo‘li (host :5433)
  docker/postgres/init-databases.sql
  .env.example
  .gitignore
  prisma/
    schema.prisma           # Company, User, Membership, Session
    migrations/
      migration_lock.toml
      20261113120000_init/migration.sql
  src/
    index.ts                # listen + graceful shutdown
    app.ts                  # Fastify app factory, CORS, errors, request id
    config.ts               # Zod env validatsiya (+ .env load)
    loadEnv.ts
    db.ts                   # Prisma client + readiness query
    errors.ts
    logger.ts               # redaction (password/token/cookie/URL)
    routes/health.ts        # /health/live, /health/ready
  test/
    helpers.ts              # TEST_DATABASE_URL izolatsiyasi majburiy
    health.test.ts
    schema.test.ts
```

Root: `.gitignore` da `!.env.example` / `!api/.env.example`. Frontend biznes kodi o‘zgartirilmagan.

---

## 2. Stack

| Qism | Tanlov |
|------|--------|
| Runtime | Node.js ≥ 20 (tekshiruvda v24.15.0) |
| Framework | Fastify 5 |
| ORM | Prisma 6 + PostgreSQL 16 |
| Validatsiya | Zod 4 |
| Test | Vitest 3 |
| Paket | npm (`api/` ichida alohida lockfile) |

Keraksiz: Redis, queue, telefoniya, STT, AI, object storage — qo‘shilmagan.

---

## 3. Lokal PostgreSQL (blocker yechimi)

**Muhit tekshiruvi:** Docker CLI/Desktop yo‘q edi; 5432/5433 band emas edi; `Program Files\PostgreSQL` yo‘q edi.

**Bajarilgan:** Windows uchun **PostgreSQL 16.16** rasmiy winget paketi `PostgreSQL.PostgreSQL.16` orqali o‘rnatildi (UAC tasdiqlangan). Servis: `postgresql-x64-16` (**Running**), port **5432**.

**SalesAI obektlari:**
- Role: `salesai` (LOGIN, **superuser emas**)
- DB: `salesai_dev` (runtime), `salesai_test` (integration test)
- Credentiallar faqat `api/.env` (gitignore); `.env.example` da faqat namunalar

Docker compose hali ham mavjud (port 5433), lekin ushbu mashinada native 5432 ishlatilmoqda.

---

## 4. Schema qisqacha

- **Company** — `slug` unique  
- **User** — `email` unique; `passwordHash` nullable (auth STAGE 2)  
- **Membership** — `ADMIN` \| `SELLER`; **unique (`companyId`, `userId`)**; FK cascade  
- **Session** — faqat `tokenHash`; `expiresAt`, `revokedAt`, `lastSeenAt`

Migratsiya: `20261113120000_init` — `salesai_dev` va `salesai_test` ga qo‘llangan; `prisma migrate status` → **Database schema is up to date!**

---

## 5. Health

| Endpoint | Natija |
|----------|--------|
| `GET /health/live` | **200** `{ status: "ok" }` — bazaga bog‘liq emas |
| `GET /health/ready` | Postgres OK → **200** `{ status: "ready" }`; ulanish xato → **503** `{ status: "not_ready" }` (secret siz) |

Ishlayotgan lokal API: **http://127.0.0.1:3001**

---

## 6. Env nomlari (qiymatlarsiz)

| Nom | Vazifa |
|-----|--------|
| `NODE_ENV` | `development` \| `test` \| `production` |
| `HOST` | default `127.0.0.1` |
| `PORT` | default `3001` |
| `DATABASE_URL` | `salesai_dev` (runtime) |
| `TEST_DATABASE_URL` | `salesai_test` (testlar; `DATABASE_URL` dan farq qilishi shart) |
| `CORS_ORIGINS` | allowlist |

Frontend `VITE_*` ga secret qo‘yilmasin.

---

## 7. Buyruqlar

```bash
cd api
npm ci
npx prisma generate
npx prisma migrate deploy    # salesai_dev (.env DATABASE_URL)
npm run dev                  # http://127.0.0.1:3001
npm run typecheck
npm run build
npm test                     # faqat salesai_test
```

Test bazasiga migrate (bir marta):

```bash
# DATABASE_URL ni vaqtincha TEST_DATABASE_URL qiymatiga o‘tkazib:
npx prisma migrate deploy
```

---

## 8. STAGE 2 uchun session / cookie / CORS rejasi

**Tanlov:** HttpOnly session cookie.

| Mavzu | Reja |
|-------|------|
| Cookie | `HttpOnly`, `Secure` (prod), `SameSite` |
| Token | Faqat hash DB’da (`Session.tokenHash`) |
| Lokal | Vite `:5173` + API `:3001` → `CORS_ORIGINS` + credentials |
| Production | Same-origin proxy yoki sibling domen + `SameSite=None; Secure` |
| CSRF | STAGE 2 da state-changing POST’lar uchun |

Auth route’lari hali yo‘q.

---

## 9. Amalda bajarilgan tekshiruvlar (yakuniy)

| Tekshiruv | Natija |
|-----------|--------|
| PostgreSQL 16 service + port 5432 | **PASS** |
| `salesai` user → `salesai_dev` / `salesai_test` | **PASS** |
| `prisma migrate deploy` (dev + test) | **PASS** |
| `prisma migrate status` (pending yo‘q) | **PASS** |
| `GET /health/live` → 200 | **PASS** |
| `GET /health/ready` → 200 (Postgres ishlaganda) | **PASS** |
| `GET /health/ready` → 503 (uzilgan/noto‘g‘ri URL; servis to‘xtatilmagan) | **PASS** |
| Vitest | **6 passed / 0 failed / 0 skipped** |
| Membership unique + FK (real DB) | **PASS** |
| `npm run typecheck` / `npm run build` | **PASS** |
| Frontend o‘zgartirilmagan | **PASS** (ushbu bosqichda tegilmadi) |

---

## 10. STAGE 1 yakuni

**STAGE 1 foundation + haqiqiy DB tekshiruvlari yakunlandi.**  
Keyingi: STAGE 2 (auth, HttpOnly cookie, RBAC, live frontend) — avtomatik boshlanmaydi.
