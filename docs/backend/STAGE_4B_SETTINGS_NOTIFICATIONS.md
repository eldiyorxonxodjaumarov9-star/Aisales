# STAGE 4B — Settings, users, profile, in-app notifications, audit

**Sana:** 2026-11-13  
**Holat:** YAKUNLANDI (lokal). Commit/push/deploy/production yo‘q. STAGE 4C: [`STAGE_4C_EXPORTS.md`](./STAGE_4C_EXPORTS.md).

## Qamrov

| Qism | Holat |
|------|--------|
| Kompaniya sozlamalari (name/phone/email/address/website/timezone) | Live API + UI |
| Meta/SIP/AI/billing | `not_configured` — ulangan deb ko‘rsatilmaydi |
| Foydalanuvchilar (list/create/role/status) | Admin, company-scoped |
| Bir martalik vaqtinchalik parol + `mustChangePassword` | Hash only; bir marta FE’da |
| Invitation (mavjud email) | Yo‘q — `USER_EXISTS_ELSEWHERE` |
| Shaxsiy profil (ism) + parol almashtirish | `/auth/me` PATCH, `/auth/change-password` |
| Ilova ichidagi bildirishnomalar | List/pagination/unread/read/read-all |
| Follow-up reminder job | Postgres dedupe, interval scheduler |
| Audit | company.update, user.create, membership.update, password_change (secretsiz) |

## API

- `GET|PATCH /company` — PATCH faqat ADMIN; client `companyId` e’tiborsiz
- `GET|POST /users`, `PATCH /users/:membershipId` — ADMIN; oxirgi faol admin himoyasi (Serializable)
- `GET|PATCH /auth/me`, `POST /auth/change-password` — role/company/status/email escalation yo‘q
- `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/:id/read`, `POST /notifications/read-all`
- Assignment → notification **shu transaction**da; `dedupeKey = assign:{historyId}`

## Reminder qoidalari

- Faqat `OPEN` follow-up, lead `archivedAt = null`
- Dedupe: `fu-due:{followUpId}:{dueAt.toISOString()}` — reschedule yangi kalit
- Catch-up: `now >= dueAt - reminderMin`; overdue 24 soat ichida bir marta
- Recipient = `FollowUp.sellerId` (reassign bilan ko‘chadi)
- DONE/CANCELLED/arxiv — eslatma yo‘q
- Matnda mijoz telefon/email yo‘q; link ruxsatsiz leadda null

## Migratsiya

`20261113190000_stage4b_settings_notifications` — `salesai_dev` + `salesai_test` (reset/drop yo‘q).

## Testlar

`npx vitest run` → **50/50 PASS** (yangi `settings-notifications.test.ts` 9 ta).

## Browser (Cursor Browser)

| Oqim | Natija |
|------|--------|
| Kompaniya nomi saqlash → refresh | PASS |
| Xodim yaratish → temp login → majburiy parol almashtirish → seller home | PASS |
| Lead assign → seller notification | PASS |
| Bitta o‘qish → refresh (unread=0) | PASS |
| Seller stats 390px | PASS (4A closeout) |
| Admin calendar 1440px | PASS (4A closeout) |
| Demo admin `:5174` | PASS |
| Demo seller switch | SKIPPED (admin session; demo seller login alohida) |
| Pointer / DataTransfer DnD | **NOT VERIFIED** |

## Cheklovlar

- Email/SMS/Telegram/push yo‘q
- Invitation oqimi yo‘q
- Audit dashboard yo‘q
- Redis/pullik queue yo‘q
- Telefoniya / AI boshlanmagan
- Commit/push/deploy/production yo‘q
