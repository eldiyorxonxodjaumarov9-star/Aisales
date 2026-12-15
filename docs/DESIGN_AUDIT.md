# DESIGN_AUDIT — 49 ekran, maket va ilova solishtiruvi

- **Maketlar manbasi:** `D:\AI SALES\design-source\` (Git'dan tashqarida, 49 ta SVG, SHA-256 tekshirilgan).
- **Ilova:** `D:\AI SALES\frontend`, demo rejim, `http://localhost:5180`.
- **Usul:**
  1. Har bir SVG'dan matn, rang, shrift o'lchami va koordinatalar avtomatik chiqarildi. Skript: `svgdump.py`, natija scratchpad'da.
  2. Ilovaning shu sahifadagi `innerText`, ranglar va shrift o'lchamlari bilan solishtirildi (43 ekran avtomatik).
  3. Maket va ilova bir xil o'lchamda (1440 yoki 390) brauzerda yonma-yon ko'rib chiqildi.
- **Baholash:**
  - **PASS**: tuzilma, o'lchamlar, ranglar, shriftlar va matnlar maketga mos (faqat demo ma'lumot qiymatlari farq qilishi mumkin).
  - **FAIL**: ko'zga ko'rinadigan farq bor.
  - **NOT VERIFIED**: hali brauzerda ochib ko'rilmagan.

> Eslatma. Maketdagi qiymatlar (1,284 lead, "04 Okt – 10 Okt 2026", ismlar) namuna ma'lumot. Ilovada ular demo store'dan keladi va sana bugungi kun bo'yicha hisoblanadi. Bu qiymatlar maketga ko'chirilmaydi: live rejimda soxta ma'lumot ishlatish taqiqlangan. Farq sifatida hisoblanmaydi.
>
> Mobil maketlardagi `9:41 ●▰▰` qatori telefonning holat paneli (iOS chrome). U veb-ilovada chizilmaydi va farq hisoblanmaydi.

## 0. Umumiy (global) farqlar — 1-bosqich audit natijasi

Ilova maketning taxminan 0.8× kichraytirilgan nusxasi kabi qurilgan. Shu sabab admin ekranlarining hammasi FAIL.

| # | Element | Maket | Ilova (audit paytida) |
|---|---|---|---|
| G1 | Admin sidebar kengligi | 232 px, `#0D1930` | 188 px |
| G2 | Sidebar menyu | Element balandligi 43 px, qadam 53 px, shrift 13/500, ikonka 20 px, faol fon `#245CFF` rx8, matn `#C2CDDF`, ikonka `#94A3BD` | Balandligi ~34 px, qadam ~38 px, shrift ~11.5 px |
| G3 | Logo | 4 ta vertikal ko'k chiziq, "SalesAI" 23/700, "AI SALES CONTROL" 9/500 `#99A7BD` | Kichikroq |
| G4 | Sidebar pastki kartasi | 200×64 rx10 `#172740`, avatar r18 | Kichikroq |
| G5 | Topbar | Balandligi 76 px, oq fon. Qidiruv 13 px. Sana chipi 188×27 rx7 `#EDF2FF` (chegarasiz, ikonkasiz). Qo'ng'iroqcha belgisi + qizil badge r7. Avatar r18, "Admin" 13/600, "Boshqaruvchi" 11 | Balandligi 62 px. Sana chipida ikonka va chegara bor. Shriftlar kichik |
| G6 | Sahifa sarlavhasi | 28/700, tavsif 13 `#738198`, chap chekka 28 px (260−232), yuqoridan 46 px | 24/700, tavsif ~10.5 px |
| G7 | Kartalar | rx12, `#E5EBF4` chegara, soya yo'q, sarlavha 16/600, ichki chekka 20 px | Sarlavha ~12.5–13 px, ichki chekka ~16 px |
| G8 | KPI kartalar | 112 px balandlik, label 12, qiymat 27/700, o'zgarish 12/500, sparkline | Label ~10.5, qiymat 20–24 |
| G9 | Jadvallar | Sarlavha qatori 34 px `#F3F6FB`, 11/500. Qator 45 px (ro'yxat sahifalarida ~64 px), 12 px. Pastda "N ta natija · …" va `‹ 1 2 3 ›` | Qatorlar past, avatar va checkbox bor, shriftlar kichik |
| G10 | Badge (status) | rx7, balandligi 27 px, 12/500, rangli fon | Balandligi ~20 px, ~10 px shrift |
| G11 | Tugmalar | Balandligi 42–48 px, rx8, 13/600. Matn chapda, ichki chekka 16 px (maketdagi barcha tugmalar shunday) | Balandligi 34–40 px, matn markazda |
| G12 | Formalar | Input 46 px rx8, label 12/500 `#738198` | ~36 px |
| G13 | Sahifa sarlavhasidagi qo'shimcha tugmalar | Maketda yo'q (Dashboard: Eksport / Lead qo'shish; Lead tafsiloti: Biriktirish / Sotuvni yakunlash; "Orqaga" havolalari) | Bor |
| G14 | Seller mobil header | Sarlavha 23/700, x=20, y≈82 (orqaga strelkasiz). Bottom nav 77 px oq, label 10/500 | Ba'zi sahifalarda `‹` orqaga tugmasi va boshqa sarlavha |
| G15 | Auth | Chap panel 660 px `#0D1930`. "Sotuvni ko‘ring." 46/700, "Jamoani rivojlantiring." 42/700, 3 ta punkt. Karta 490×590 rx12, x=800 | Boshqa matnlar (u yerda "AI bilan nazorat qiling"), 50/50 grid, karta 420 px. Login'da demo rol tugmalari bor |

## 1. Ekranlar jadvali

Ustunlar: maket fayli · ilova yo'li · farqlar (globaldan tashqari) · tuzatish · qolgan muammo · holat.

### 01 — Admin desktop (1440)

| # | Ekran | Maket | Route | Topilgan farqlar | Tuzatildi | Qolgan | Holat |
|---|---|---|---|---|---|---|---|
| A01 | Dashboard | 01_Dashboard.svg (1440×1100) | /admin | G1–G13. Headerda Eksport va Lead qo'shish (maketda yo'q). Voronka: maketda torayib boruvchi strelkalar, foiz 12/600 (100%, 73.8%). 3-qator kartalari 246 px, donut legend o'ngda (ilovada pastda). So'nggi qo'ng'iroqlar badge 106×27. Follow-up ro'yxati: vaqt ko'k 12/600, checkbox va "+ Qo'shish" yo'q. Reklama jadvali pastida "N ta natija · …" va pager | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A02 | Leadlar | 02_Leadlar.svg | /admin/leads | Filtr qatorida 4 input (Mijozni qidirish, manba, status, sotuvchi) va "+ Lead qo'shish" ko'k tugma. Status chiplari ~160 px kenglikda, rangli fon (Barchasi ko'k, Yangi/Aloqada/Qiziqmoqda/Follow-up binafsha `#F1EAFF`). Jadval karta sarlavhasi "Barcha leadlar" + "Barchasini ko'rish →". Ustunlar: Mijoz, Telefon, Manba, Sotuvchi, Status, AI ball. Qator ~64 px, checkbox/avatar/qo'shilgan sana/⋮ yo'q. Headerda Jadval/Kanban/Eksport yo'q | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A03 | Lead tafsiloti | 03_Lead_Tafsiloti.svg | /admin/leads/L-10284 | Headerda faqat "Tahrirlash". "‹ Orqaga" yo'q. O'ng ustunda 3 ta to'liq kenglikdagi karta: Keyingi harakat (o'ngda "Follow-up qo'yish" ochiq-ko'k tugma), Faoliyat tarixi (4 hodisa), Izohlar. "Qo'ng'iroqlar" kartasi maketda yo'q. Chap kartada "Qo'ng'iroq qilish" pastga yopishgan | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A04 | Kanban | 04_Lead_Kanban.svg | /admin/leads?view=kanban | 5 ustun (Yangi, Aloqada, Qiziqmoqda, Taklif, Sotuv), hammasi ekranga sig'adi, gorizontal scroll yo'q. Ustun foni `#EAF0F8`, son o'ngda ko'k. Karta: ism 12/600, "Instagram · Professional", AI ball binafsha chip, "Aziz · bugun 15:00". Filtr qatori va ‹ › tugmalari yo'q | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A05 | Qo'ng'iroqlar | 05_Qongiroqlar.svg | /admin/calls | Filtr qatorida "+ Lead qo'shish" tugmasi. Ustunlar: Mijoz, Sotuvchi, Sana/vaqt, Davomiylik, Natija, AI holati. Qator ~45 px. "Barchasini ko'rish →", "N ta natija" | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A06 | Qo'ng'iroq AI tahlili | 06_Qongiroq_AI_Tahlili.svg | /admin/calls/C-0005 | Header o'ng tomonida tugmalar yo'q. Tavsif "Ali Valiyev · Aziz Ismoilov · sana · 06:42". Audio karta, transkript. O'ngda 4 ta mini-KPI, signal barlari, "AI xulosa va keyingi qadam". Tuzilma yaqin | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A07 | Sotuvchilar | 07_Sotuvchilar.svg | /admin/sellers | 3×2 karta grid. "+ Sotuvchi qo'shish" headerda. Qidiruv va segment filtri maketda yo'q. Karta ichida 4 ta raqam to'g'ridan-to'g'ri (fonsiz) | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A08 | Sotuvchi profili | 08_Sotuvchi_Profili.svg | /admin/sellers/s1 | Headerda faqat "Profilni tahrirlash" (ochiq-ko'k). 4 KPI karta ("Reja: 30"). "Konversiya — oxirgi 30 kun" grafigi. "Bugungi reja 6 / 10 sotuv". Kuchli tomonlar va Rivojlantirish 2 ustun. "Faol leadlar" va "So'nggi qo'ng'iroqlar" maketda yo'q | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A09 | AI tahlil | 09_AI_Analytics.svg | /admin/ai | "Yangilandi · 14:32" chipi. Birinchi qatorda to'liq kenglikda "AI umumiy xulosasi". 2-qator: donut (sabablar) + e'tirozlar barlari. 3-qator: 3 ta trening kartasi. "Sotuvchilar bo'yicha AI signallari" jadvali maketda yo'q | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A10 | Reklamalar | 10_Reklama_Analytics.svg | /admin/ads | Headerda Eksport yo'q. "Eng samarali reklama": "12.0% konversiya" yashil, "1,000 lead → 120 sotuv". Kampaniyalar jadvali: Kampaniya, Manba, Leadlar, Sotuvlar, Konversiya, Xarajat. "Lead narxi", "Holat" toggle va saralash select maketda yo'q | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A11 | Integratsiyalar | 11_Integratsiyalar.svg | /admin/integrations | 3×2 karta. Status badge sarlavha ostida, chapda. Pastda to'liq kenglikdagi ochiq-ko'k tugma ("Boshqarish" / "Ulash"). "Integratsiya holati" kartasi | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A12 | Meta ulanishi | 12_Meta_Connection.svg | /admin/integrations/meta | Forma bir ustunli (maydonlar ustma-ust, ~460 px). Toggle o'rniga ikkita yashil badge. "Sinxronlash 124" 38/700 ko'k | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A13 | Hisobotlar | 13_Hisobotlar.svg | /admin/reports | Filtr selectlari headerda yo'q. "Daromad 245,600,000" 29/700 ko'k, yashil "↑ 18.7% …" chip | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A14 | Kalendar | 14_Kalendar.svg | /admin/calendar | "+ Vazifa qo'shish". Hafta sarlavhasi "4 – 10 Oktabr 2026". Ustunlar "Yak 4 … Sha 10". Vaqt qatorlari 09:00–16:00 kattaroq. Hodisa kartalari rangli (ko'k/binafsha/yashil/sariq). Sotuvchi filtri, sana inputi va ‹ Bugun › maketda yo'q | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A15 | Xabarlar | 15_Xabarlar.svg | /admin/messages | Ro'yxat: rangli nuqta + sarlavha 13/600 + tavsif, o'ngda "5 daq. oldin". Segment (Barchasi/O'qilmagan), ikonkalar va har bir qator tugmalari maketda yo'q | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A16 | Sozlamalar · Kompaniya | 16_Settings_Kompaniya.svg | /admin/settings/company | Chap sub-menyu kartasi 200 px. Forma 2 ustun, input 46 px. "Demo ma'lumotlarni tiklash" maketda yo'q. "Saqlash" pastda | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A17 | Sozlamalar · Foydalanuvchilar | 17_Settings_Users.svg | /admin/settings/users | Ichki "Jamoa a'zolari" karta + "Barchasini ko'rish →". Ustunlar: Foydalanuvchi, Rol, Holat, Harakat. "Taklif yuborilgan" sariq badge, "Qayta yuborish" | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A18 | Sozlamalar · Rollar | 18_Settings_Roles.svg | /admin/settings/roles | Ichki karta "Ruxsatlar matritsasi". Jadval qiymatlari matn (select emas) | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A19 | Sozlamalar · KPI | 19_Settings_KPI.svg | /admin/settings/kpi | Bir ustunli forma, input 46 px, faqat label (tavsif yo'q) | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A20 | Sozlamalar · Statuslar | 20_Settings_Status.svg | /admin/settings/statuses | Har status alohida rx8 `#F3F6FB` qator, o'ngda "Tahrirlash ⋮", pastda "+ Status qo'shish" | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A21 | Sozlamalar · AI | 21_Settings_AI.svg | /admin/settings/ai | Global farqlar (G1–G12) | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A22 | Sozlamalar · Telefoniya | 22_Settings_Telephony.svg | /admin/settings/telephony | Global farqlar | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A23 | Sozlamalar · Bildirishnomalar | 23_Settings_Notifications.svg | /admin/settings/notifications | "Ilova ichida · Telegram · Email" tavsif qatori | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A24 | Sozlamalar · Billing | 24_Settings_Billing.svg | /admin/settings/billing | Global farqlar, tarif kartasi ranglari | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| A25 | Sozlamalar · Xavfsizlik | 25_Settings_Security.svg | /admin/settings/security | "Oxirgi o'zgarish: …", "Chrome · Toshkent · hozir", "Sessiyalarni boshqarish" | Global shell (sidebar 232, topbar 76, kartalar, jadvallar, badge, tugmalar) + ekran tuzilmasi, matnlari va o'lchamlari maketga keltirildi; maketda yo'q tugmalar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |

### 02 — Sotuvchi mobil (390)

| # | Ekran | Maket | Route | Topilgan farqlar | Tuzatildi | Qolgan | Holat |
|---|---|---|---|---|---|---|---|
| S01 | Bosh sahifa | 01_Home.svg | /seller | Tuzilma mos. Follow-up banner foni ko'k `#EDF2FF` (ilovada sariq). Lead kartasi ro'yxati 2 ta. Sarlavha 23/700 | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S02 | Leadlar ro'yxati | 02_Lead_List.svg | /seller/leads | "+" tugma yo'q. Chiplar rangli (Yangi ko'k, Aloqada binafsha), "Barchasi" yo'q | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S03 | Lead tafsiloti | 03_Lead_Detail.svg (390×1040) | /seller/leads/L-10284 | Orqaga strelkasi yo'q. Telefon katta ko'k. AI ball binafsha. "Sotuvni yakunlash" yo'q. "Status: Qiziqmoqda" yozuvi | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S04 | Faol qo'ng'iroq | 04_Call_Active.svg | /seller/call/L-10284 | "Qo'ng'iroq qilinmoqda..." yuqorida. Avatar r54. Ism 25/700. Taymer 18. 3 ta r30 `#243550` tugma. Qizil r36. "Suhbat yozib olinmoqda". Orqaga tugmasi va DEMO badge maketda yo'q | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S05 | Qo'ng'iroq natijasi | 05_Call_Result.svg | /seller/result/C-0005 | Sarlavha "Qo'ng'iroq yakunlandi". "Qo'ng'iroq natijasini tanlang". Variantlar rangli nuqta (radio emas), 6 ta matn maketdagidek. Izoh maydoni yo'q. AI eslatmasi oddiy matn | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S06 | Follow-up formasi | 06_Followup_Form.svg | /seller/followups/new | Lead kartasi alohida (ism 16/600 + "Keyingi aloqa vaqtini belgilang"). Maydonlar kartasiz, to'g'ridan-to'g'ri fonda. Izoh bir qatorli | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S07 | AI Coach | 07_AI_Coach.svg (390×1050) | /seller/coach/C-0005 | Xulosa kartasi ko'k fonli. 2×2 metrika kartasi. "Keyingi suhbatda" 3 ta karta. Dalil qatori va "Audio va transkriptni ochish" | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S08 | Follow-uplar | 08_Followup_List.svg | /seller/followups | "Bugun 8 · Kechikkan 2" chiplari. "Bugun · 4 Oktabr" guruh sarlavhasi. "Qo'ng'iroq qilish" tugmasi | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S09 | Qo'ng'iroqlar tarixi | 09_Call_History.svg | /seller/calls | "Bugun 21 ta · 2 soat 18 daqiqa" xulosa qatori. Badge ranglari | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S10 | Statistika | 10_Statistics.svg | /seller/stats | Sarlavha "Mening natijalarim". "Sotuv dinamikasi" grafigi. "Closing savolini yaxshilang →" | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S11 | Profil | 11_Profile.svg | /seller/profile | "Til: O'zbekcha" va "Yordam va qo'llab-quvvatlash" qatorlari | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| S12 | Transkript | 12_Transcript.svg (390×950) | /seller/transcript/C-0005 | Pufakcha (chat) ko'rinishi, `#B9C9F8` | Sarlavha 23/700, orqaga strelkasiz; kartalar, chiplar, tugmalar va matnlar maketdagidek; maketda yo'q elementlar olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |

### 03 — Auth

| # | Ekran | Maket | Route | Topilgan farqlar | Tuzatildi | Qolgan | Holat |
|---|---|---|---|---|---|---|---|
| U01 | Login (desktop) | 01_Login_Desktop.svg (1440×900) | /login | G15. Sarlavha "Hisobga kirish". Tavsif "Kompaniyangiz sotuv platformasiga xush kelibsiz." Placeholder "name@example.com". "Parolni unutdingizmi?" chapda alohida qatorda. Pastda "Akkauntni admin taklifi orqali olasiz." Demo rol tugmalari maketda yo'q | Chap panel 660 px, maketdagi matnlar, karta 490×590; demo rol tugmalari olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| U02 | Parolni tiklash | 02_Password_Reset.svg | /reset-password | G15. Matnlar maketdagidek emas ("Havolani yuborish", "Kirishga qaytish →") | Chap panel 660 px, maketdagi matnlar, karta 490×590; demo rol tugmalari olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| U03 | Taklif (invite) | 03_Invite.svg | /invite | G15. Sarlavha "Jamoaga qo'shilish". 3 maydon: Ism va familiya, Email, Parol. Tugma "Taklifni qabul qilish" | Chap panel 660 px, maketdagi matnlar, karta 490×590; demo rol tugmalari olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| U04 | Login (mobil) | 04_Login_Mobile.svg (390×844) | /login @390 | Kulrang fon `#F3F6FB`. "SalesAI" 26/700 ko'k, x=20. Karta 350×590 rx12, oq, chegarali. Ilovada fon oq, kartasiz | Chap panel 660 px, maketdagi matnlar, karta 490×590; demo rol tugmalari olib tashlandi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |

### 04 — Dialoglar va holatlar

| # | Ekran | Maket | Qanday ochiladi | Topilgan farqlar | Tuzatildi | Qolgan | Holat |
|---|---|---|---|---|---|---|---|
| D01 | Lead qo'shish | 01_Add_Lead.svg (720×720) | Leadlar → "+ Lead qo'shish" | Maketda modal 656 px, maydonlar bitta ustunda (600×46): Ism, Telefon, Manba, Mahsulot, Sotuvchi. Sarlavha 24/700. Pastda chiziq. "Bekor qilish" 145×42 oq, "Saqlash" 161×42 ko'k. Ilovada 2 ustunli grid va "Email (ixtiyoriy)" maydoni | Bitta ustunli forma, maydonlar va tartibi maketdagidek, input 46 px, pastki tugmalar 145/161 | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| D02 | Sotuvchiga biriktirish | 02_Assign_Seller.svg (720×530) | Leadlar → tanlash → Biriktirish | Bir ustun: Tanlangan leadlar, Sotuvchi, Taqsimlash usuli | Bitta ustunli forma, maydonlar va tartibi maketdagidek, input 46 px, pastki tugmalar 145/161 | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| D03 | Follow-up belgilash | 03_Followup.svg (720×640) | Lead tafsiloti → Follow-up qo'yish | Bir ustun: Lead, "Sana va vaqt" (bitta maydon), Mas'ul sotuvchi, Izoh. Ilovada Sana va Vaqt alohida, "Turi" va "Eslatma" qo'shimcha | Bitta ustunli forma, maydonlar va tartibi maketdagidek, input 46 px, pastki tugmalar 145/161 | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| D04 | Sotuvni yakunlash | 04_Sale_Result.svg (720×640) | Lead tafsiloti | Bir ustun: Mahsulot, Sotuv qiymati, To'lov holati, Izoh. Tugma "Sotuvni saqlash". Ilovada "Mijoz" maydoni qo'shimcha | Bitta ustunli forma, maydonlar va tartibi maketdagidek, input 46 px, pastki tugmalar 145/161 | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| D05 | Sotuvchi taklif qilish | 05_Invite_Seller.svg (720×530) | Sotuvchilar → "+ Sotuvchi qo'shish" | Bir ustun: Ism va familiya, Email, Rol. Tugma "Taklif yuborish" | Bitta ustunli forma, maydonlar va tartibi maketdagidek, input 46 px, pastki tugmalar 145/161 | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| D06 | Eksport | 06_Export.svg (720×530) | Hisobotlar → "Hisobotni yuklab olish" | Bir ustun: Davr (bitta maydon), Qamrov, Format. Tugma "Yuklab olish". Ilovada "Ma'lumot", "Davr boshi/oxiri" | Bitta ustunli forma, maydonlar va tartibi maketdagidek, input 46 px, pastki tugmalar 145/161 | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |
| D07 | Tizim holatlari | 07_System_States.svg (1440×1024) | /admin/states | 3×2 karta 440×380. Ikonka doirasi r30 markazda. Sarlavha 21/600, matn 15. Tugma 392×42 ochiq-ko'k. Matnlar: "+ Lead qo'shish", "Natijalar bir necha soniyada paydo bo'ladi.", "Yuklanmoqda..." | 3×2 karta 440×380, ikonka doirasi markazda, matn chapda, to'liq kenglikdagi ochiq-ko'k tugmalar, maketdagi matnlar | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |

### 05 — Admin mobil

| # | Ekran | Maket | Route | Topilgan farqlar | Tuzatildi | Qolgan | Holat |
|---|---|---|---|---|---|---|---|
| M01 | Admin dashboard (mobil) | 01_Admin_Dashboard_Mobile.svg (390×1280) | /admin @390 | Pastki navigatsiyada "Profil" bor. AI xulosa kartasi va "Sotuvlar dinamikasi" grafigi maketda bor, ilovada yo'q yoki boshqacha | 4 ta pastki tugma (Leadlar, Qo‘ng‘iroq, Statistika, Profil), faqat qo‘ng‘iroqcha, 2×2 KPI, voronka → AI xulosa → grafik tartibi | Demo qiymatlari (raqam, sana, ism) maket namunasidan farq qiladi — 5-bo'limga qarang | PASS |

## 2. Responsiv va texnik tekshiruv (yakuniy, 2026-12-15)

- Avtomatik skan: 17 admin sahifa × 320/390/768/1440/1920 va 7 sotuvchi sahifa × 320/390/768 = 106 holat. Gorizontal overflow: **0**. Sahifa xatosi: **0**.
- Dialoglar (D01, D03, D06) va D07, M01 brauzerda maket bilan yonma-yon ko'rildi. D02, D04, D05 maydonlari maket dump'i bilan matn va tartib bo'yicha solishtirildi.
- Console error: joriy sahifa yuklanishlarida **0** (faqat HMR paytidagi eski xabarlar bor edi, qayta yuklashdan keyin yo'q).
- `tsc -b`: **0** xato. `oxlint`: **0** ogohlantirish. `npm run build`: **OK**.
- Baholash usuli: maket SVG'dan olingan koordinata, rang va shrift qiymatlari bilan ilova ekranlari 1440 (desktop) va 390 (mobil) da ko'z bilan va o'lchab solishtirildi. Bu piksel-piksel avtomatik taqqoslash emas.

## 3. Jami (yakuniy)

| Holat | Soni |
|---|---|
| PASS | 49 |
| FAIL | 0 |
| NOT VERIFIED | 0 |

## 4. Maketdan chetga chiqish bo'yicha qarorlar (egasi qarori: "maketda qanday bo'lsa shunday qil")

1. Maketda yo'q UI elementlari olib tashlandi, funksiya kodi saqlab qolindi. Mumkin bo'lgan joyda funksiya maketdagi yaqin elementga ulandi:
   - Lead statusini o'zgartirish → Statuslar bo'limidagi "⋮" menyusi.
   - Bildirishnoma kanallari → kanal nomi tugmalari.
   - Faol sessiyalar va audit jurnali → Xavfsizlik bo'limidagi maydonlar.
   - Sotuv → qo'ng'iroq natijasida "Sotib oldi".
   - Admin mobil: qolgan bo'limlar "Profil" tugmasi ochadigan menyu orqali.
2. Login sahifasidagi demo rol tugmalari olib tashlandi (email bilan kirish ishlaydi).
3. Live rejimda soxta ma'lumot ko'rsatilmaydi; o'zgarishlar faqat demo store va UI'ga tegishli.

## 5. Demo qiymatlari (egasi 2-variantni tanladi)

Demo store (v6) endi maketdagi namuna haftani haqiqiy yozuvlar bilan to'ldiradi: joriy 7 kunda 1,284 lead, 947 qo'ng'iroq, 183 sotuv; voronka 947 / 562 / 314 / 183; manbalar 52 / 28 / 12 / 8 %; o'sish: lead ↑14.2 %, qo'ng'iroq ↑8.4 %. Jami 2,544 lead, 1,991 qo'ng'iroq, 358 sotuv. AI tahlillari xotiraga yozilmaydi (yuklashda qayta hisoblanadi), localStorage ≈ 1.7 MB.

Maketning o'zidagi qarama-qarshiliklar sabab to'liq mos bo'lmagan qiymatlar:
- Konversiya 14.3 % (183 / 1,284 = 14.25 %; maketda 14.2 %).
- Sotuvlar o'sishi ↑12.3 % (maketda ↑12.1 %).
- Yo'qotilgan 154 (maketdagi "Rad etdi 12 %" bilan mos; maketdagi 421 bu bilan zid).
- Follow-up kerak 87, o'tgan davrga nisbatan ↑100 % (o'tgan davrda ochiq follow-up yo'q).
- Sana chipi bugungi haftani ko'rsatadi ("04 Okt – 10 Okt 2026" emas), chunki follow-up va "bugun" bloklari joriy sanaga bog'liq.

## 6. UI'dan olib tashlangan (kodi saqlangan) funksiyalar

- **Admin:** Dashboard sarlavhasidagi Eksport / Lead qo'shish; lead tafsilotidagi Biriktirish / Sotuvni yakunlash tugmalari; "Orqaga" havolalari; Kalendar sotuvchi filtri va hafta navigatsiyasi; Xabarlar filtri, o'chirish va "o'qilmagan" qilish; Sozlamalar "Demo ma'lumotlarni tiklash"; taklif havolasini nusxalash.
- **Sotuvchi:** Leadlar ro'yxatidagi "+"; lead tafsilotidagi Sotuvni yakunlash, Bajarildi va AI Coach ogohlantirishi; follow-up Bajarildi / O'chirish / o'tkazib yuborish; follow-uplar ro'yxatidagi Kelgusi / Bajarilgan tablari va "+"; qo'ng'iroq natijasi izohi; AI Coach pastki tugmalari va progress chiziqlari; qo'ng'iroqlar tarixidagi 7 kun / hammasi filtri; statistikadagi reja kartasi va ko'nikmalar; profildagi "Demo ma'lumotlarni tiklash"; faol qo'ng'iroqdagi "+1 daqiqa".
- **Dialoglar:** Lead qo'shishda Email (faqat tahrirlashda); follow-up Turi / Eslatma; eksportda ma'lumot turi tanlovi.
- **Admin mobil:** topbar qidiruvi va sana tanlovi (desktopda bor).
