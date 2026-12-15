# STAGE 5A — Samsung qurilma telefoniya sinovi (tayyorgarlik)

**Sana:** 2026-11-13  
**Holat:** Tayyorgarlik. APK / SIP / audio upload / AI **yo‘q**. Commit/push/deploy/production yo‘q.

**Maqsad (keyinroq):** menejer Android/Samsung telefonida CRM tugmasini bosadi → o‘z SIM raqamidan qo‘ng‘iroq → suhbat yozuvi CRM’ga keladi.

**Hozirgi FE:** ruxsatli lead uchun «Qo‘ng‘iroq qilish» / `tel:` → qurilma dialer. Bu amal **suhbat boshlandi/ulandi/tugadi** deb qayd etilmaydi; «Yozilmoqda», taymer, davomiylik yoki qo‘ng‘iroq statistikasi **yo‘q**. Demo `ActiveCall` simulyatsiyasi live oqimga **aralashtirilmagan**.

## Inventar (kod)

| Joy | Holat |
|-----|--------|
| Live seller lead tafsiloti | `tel:` + «Qo‘ng‘iroq qilish» (`src/live/telLink.ts`) |
| Live admin lead tafsiloti | xuddi shu (arxivlanmagan) |
| Live `/seller/call/:leadId` | **yo‘q** (demo ActiveCall live’da emas) |
| Call lifecycle API / recording upload | **yo‘q** (keyingi bosqich) |

## Desktop tekshiruv

| Tekshiruv | Natija |
|-----------|--------|
| Live lead → tugma / `tel:` href normalizatsiya (`tel:+998…`) | Kod tayyor; desktopda dialer ochilishi OS’ga bog‘liq |
| Desktop `tel:` bosilishi = real qo‘ng‘iroq | **NOT VERIFIED** / PASS deb belgilanmaydi |
| Demo simulyatsiya live’ga aralashmagani | PASS (LiveApp’da ActiveCall route yo‘q) |

## Qurilma sinov jadvali (Samsung)

Telefon hali ulanmagan / sinov o‘tkazilmagan — barcha qatorlar **NOT VERIFIED**.

| # | Tekshiruv | Natija | Izoh |
|---|-----------|--------|------|
| 1 | Telefon modeli (masalan Galaxy A/S/…) | **NOT VERIFIED** | |
| 2 | Android versiyasi | **NOT VERIFIED** | |
| 3 | One UI versiyasi | **NOT VERIFIED** | |
| 4 | CRM live (Chrome/Samsung Internet) ochiladi, seller/admin login | **NOT VERIFIED** | |
| 5 | Ruxsatli lead → «Qo‘ng‘iroq qilish» → dialer ochiladi | **NOT VERIFIED** | |
| 6 | Dialer’da raqam to‘g‘ri (normalizatsiya, `+998…`) | **NOT VERIFIED** | |
| 7 | Qo‘ng‘iroq o‘z SIM orqali chiqadi | **NOT VERIFIED** | |
| 8 | Samsung auto call recording mavjud / yoqilgan | **NOT VERIFIED** | Model/region cheklovi bo‘lishi mumkin |
| 9 | Yozuv **ikki tomon** audioni o‘z ichiga oladi | **NOT VERIFIED** | |
| 10 | Yozuv fayl joylashuvi aniq (Internal storage / Recordings / Call) | **NOT VERIFIED** | Aniq path modelga qarab |
| 11 | Faylga ruxsat bilan o‘qish mumkin (Files / MediaStore) | **NOT VERIFIED** | |
| 12 | Faylni CRM’ga ruxsat bilan uzatish (keyingi bosqich) | **NOT VERIFIED** | APK/upload hali yo‘q |
| 13 | CRM’da «qo‘ng‘iroq boshlandi» yolg‘on qayd yo‘q | **PASS (kod)** | `tel:` faqat dialer; lifecycle yozilmaydi |

## Cheklovlar

- Haqiqiy suhbat yozuvi CRM’ga tushishi — **keyingi bosqich** (APK yoki boshqa adapter).
- SIP / WebRTC / server-side telephony — **boshlanmagan**.
- AI / transkripsiya — **boshlanmagan**.
- Pointer DnD (4B/4C) — alohida **NOT VERIFIED**, bu stage’da o‘zgarmagan.

## Keyingi qadam (avtomatik emas)

1. Jadvaldagi 1–11 ni haqiqiy Samsung qurilmada to‘ldirish.
2. Keyin alohida bosqich: yozuvni ruxsat bilan olish + CRM upload (APK/SIP emas, foydalanuvchi tanlovi bilan).
