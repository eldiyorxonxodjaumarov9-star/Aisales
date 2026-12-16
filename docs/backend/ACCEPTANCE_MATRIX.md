# SalesAI — ACCEPTANCE_MATRIX

Manba: SalesAI_Claude_TZ.md v1.0. Har PASS dalilga ega bo‘lishi shart. Mock/demo PASS emas.
Oxirgi yangilanish: 16.12.2026 (Seans 4)

| ID | Talab | Muhit | Holat | Dalil / sabab | Keyingi qadam |
|---|---|---|---|---|---|
| FE | 49 dizayn holati, demo SPA | Lokal brauzer | PARTIAL | tsc 0, lint 0/0, build OK; 37 route; 132 responsive holatda toshish yo‘q. Maketlar yo‘q | Maketlar papkasi kerak (Q01) |
| S0 | Demo audit, reja | — | PASS | IMPLEMENTATION_PLAN v2.0, PROJECT_STATUS | — |
| S1 | Fastify, Prisma, health, DB | Lokal, salesai_test | PASS | foundation testlari 6/6; build + health smoke | — |
| S2 | Auth, CSRF, RBAC | Lokal, salesai_test | PASS | auth testlari 14/14; brauzerda login + majburiy parol almashtirish | Umumiy rate-limit store (9A) |
| S3 / 3.1 | Lead CRUD, sotuv, Kanban | Lokal, salesai_test | PASS | crm testlari; brauzerda lead → sotuv | Kanban touch sinovi (Q02) |
| S4A | KPI, kalendar | Lokal, salesai_test | PASS | dashboard testlari; hisobotlar sahifasi bazadan | — |
| S4B | Sozlamalar, a’zolar, eslatmalar | Lokal, salesai_test | PASS | settings testlari; brauzerda a’zo yaratish | — |
| S4C | CSV/XLSX/PDF eksport | Lokal, salesai_test | PASS | exports testlari; brauzerda 3 format, calls → 503 | — |
| LIVE | Frontend live rejim, /api proxy | Lokal brauzer, 390 + 1440 | PASS (lokal) | 16.12: login, CRM amallari, eksport API orqali | Production muhit (egasi ruxsati) |
| E11-FE | Live’da demo ma’lumotga qaytmaslik | Lokal brauzer | PASS | Ulanmagan modullar “hali ulanmagan” holatini ko‘rsatadi | — |
| EMPTY | Bo‘sh holatlar | Lokal brauzer | PASS (demo) | 7 sahifa × 390/1440, bo‘sh store | — |
| Q01 | 49 maket ↔ route solishtirish | — | BLOCKED | Maketlar papkasi yo‘q | Maketlar kerak |
| Q02 | Kanban pointer/touch | Brauzer | NOT VERIFIED | Backend kerak | |
| Q03 | Native PDF bo‘sh sahifa | Lokal | PASS | 6 sahifali namunada bo‘sh sahifa yo‘q | — |
| Q04 | Timezone moslik | Lokal, salesai_test | PASS | Kun chegaralari kompaniya timezone’i bo‘yicha (dashboard testlari) | — |
| Q05 | Bloklangan seller siyosati | — | TODO | | |
| Q06 | Integratsiyalar not_configured | Lokal brauzer | PASS | Live integratsiyalar sahifasi: 6 modul “Sozlanmagan” | API’dan holat olish (5+) |
| 5A-UI | Live tel: tugma mantiqi | Node + brauzer | PARTIAL | callIntent 11/11; demo simulyatsiya ishlaydi; live sahifa backendsiz ochilmaydi | Backend + telefon |
| 5A | Qurilma sinovi M01 | Qurilma | NOT VERIFIED | Telefon sinovi yo‘q | Rozilik bilan test |
| 5B | PhoneBinding, CallAttempt, CallEvent | — | TODO | | |
| 5C | Tanlangan usul integratsiyasi | — | TODO | 5A qarori kerak | |
| 6 | Audio yozuv va saqlash | — | TODO | Demo pleyer mock | |
| 7 | Transkripsiya | — | TODO | Demo transkript mock | |
| 8 | AI Coach | — | TODO | Demo tahlil mock | |
| 9A | Muhitlar, xavfsizlik, monitoring | — | TODO | | |
| E01–E12 | Yakuniy qabul ssenariylari | — | TODO | | |
| 9C | Reliz | — | TODO | Egasi ruxsati kerak | |
