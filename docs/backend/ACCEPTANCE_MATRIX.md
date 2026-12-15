# SalesAI — ACCEPTANCE_MATRIX

Manba: SalesAI_Claude_TZ.md v1.0. Har PASS dalilga ega bo‘lishi shart. Mock/demo PASS emas.
Oxirgi yangilanish: 14.12.2026 (Seans 1)

| ID | Talab | Muhit | Holat | Dalil / sabab | Keyingi qadam |
|---|---|---|---|---|---|
| FE | 49 dizayn holati, demo SPA | Lokal brauzer | PARTIAL | tsc 0, lint 0/0, build OK; 37 route; 132 responsive holatda toshish yo‘q. Maketlar yo‘q | Maketlar papkasi kerak (Q01) |
| S0 | Demo audit, reja | — | BLOCKED | docs/backend yo‘q | To‘liq nusxa |
| S1 | Fastify, Prisma, health, DB | — | BLOCKED | api/ yo‘q (Cursor: 6/6 REPORTED) | To‘liq nusxa |
| S2 | Auth, CSRF, RBAC | — | BLOCKED | api/ yo‘q (REPORTED 18/18) | To‘liq nusxa |
| S3 / 3.1 | Lead CRUD, sotuv, Kanban | — | BLOCKED | api/ yo‘q (REPORTED 31, 33) | To‘liq nusxa |
| S4A | KPI, kalendar | — | BLOCKED | api/ yo‘q (REPORTED 41/41) | To‘liq nusxa |
| S4B | Sozlamalar, a’zolar, eslatmalar | — | BLOCKED | api/ yo‘q (REPORTED 50/50) | To‘liq nusxa |
| S4C | CSV/XLSX/PDF eksport | — | BLOCKED | api/ yo‘q (REPORTED 61/61) | To‘liq nusxa |
| LIVE | Frontend live rejim, /api proxy | Lokal brauzer | PARTIAL | 15.12: mode.ts, api.ts, proxy, LiveApp gate; server yo‘q/bor holatlari brauzerda ko‘rildi. CRM sahifalari backendsiz ulanmagan | Backend 2-bosqich |
| E11-FE | Live’da demo ma’lumotga qaytmaslik | Lokal brauzer | PASS (frontend) | Live’da DemoProvider mount qilinmaydi | Backend bilan qayta sinash |
| EMPTY | Bo‘sh holatlar | Lokal brauzer | PASS (demo) | 7 sahifa × 390/1440, bo‘sh store | — |
| Q01 | 49 maket ↔ route solishtirish | — | BLOCKED | Maketlar papkasi yo‘q | Maketlar kerak |
| Q02 | Kanban pointer/touch | Brauzer | NOT VERIFIED | Backend kerak | |
| Q03 | Native PDF bo‘sh sahifa | Brauzer | NOT VERIFIED | Backend kerak | |
| Q04 | Timezone moslik | — | TODO | | |
| Q05 | Bloklangan seller siyosati | — | TODO | | |
| Q06 | Integratsiyalar not_configured | Lokal brauzer | PARTIAL | Live gate’da 7 modul not_configured; API’dan holat olish yo‘q | Backend |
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
