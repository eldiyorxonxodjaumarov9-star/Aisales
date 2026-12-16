# 5A. Bitta haqiqiy telefonda sinov (Device pilot)

**Holat:** NOT VERIFIED — haqiqiy telefonda sinov hali o‘tkazilmagan.
**Oxirgi yangilanish:** 16.12.2026

Bu hujjatga faqat haqiqiy telefonda ko‘rilgan natija yoziladi. Taxmin, "bo‘lishi kerak" yoki boshqa telefon natijasi PASS deb yozilmaydi. Bitta telefon natijasi 10 ta telefonga tatbiq etilmaydi.

Hisobotga **audio fayl, haqiqiy telefon raqami, parol yoki shaxsiy ma’lumot qo‘shilmaydi.** Raqamlar faqat oxirgi 2 raqami bilan yoziladi (masalan `+998 ** *** ** 67`).

---

## 1. Kod tomoni (telefonsiz tekshirildi)

| Tekshiruv | Natija | Dalil |
|---|---|---|
| Live tugma faqat shu leadning raqamini `tel:` bilan ochadi | PASS (kod) | `src/lib/callIntent.ts`, `src/components/CallButton.tsx` |
| Format faqat `+998` + 9 raqam (bo‘sh joy, chiziq, qavs e’tiborsiz) | PASS (kod) | 7 ta holat tekshirildi: to‘g‘ri, 8 raqam, +998 siz, bo‘sh, arxiv, ruxsat yo‘q, `;` qo‘shilgan |
| Noto‘g‘ri raqam / arxiv / ruxsat yo‘q → tugma o‘chiq, sabab yoziladi | PASS (kod) | `callIntent` → `invalid_phone` / `archived` / `forbidden` |
| Sotuvchi faqat o‘z leadiga qo‘ng‘iroq qila oladi | PASS (kod) | `pages/seller/LeadDetail.tsx`: `allowed={lead.sellerId === me.id}` (API ham boshqa sotuvchi leadini bermaydi) |
| Tugma bosilishi "ulandi / javob berildi / yozildi" deb belgilanmaydi | PASS (kod) | Live’da oddiy `<a href="tel:...">`, hech qanday API chaqiruvi yo‘q |
| Demo rejimida simulyatsiya avvalgidek | PASS (kod) | `IS_LIVE` false bo‘lsa `onDemoCall` |
| Production saytda shu kod ishlayapti | PASS | aisales-iota.vercel.app `callIntent-*.js` chunkida `998\d{9}` va `tel:` bor (16.12.2026) |
| Haqiqiy telefonda terish oynasi ochilishi | **NOT VERIFIED** | Telefon sinovi kerak |

Muhim: tugma bosildi = faqat **niyat**. Brauzerdan chiqish va qaytish ham qo‘ng‘iroq bo‘lganiga dalil emas.

---

## 2. Sinov uchun kerak bo‘ladigan narsalar

1. **Android telefon** (sotuvchi ishlatadigan model bo‘lgani yaxshi, masalan Samsung). O‘z SIM kartasi bilan.
2. **Ikki sinovchi**, ikkalasi ham suhbat yozilishiga **rozi**: A — sotuvchi (telefonni ushlab turadi), B — "mijoz" (boshqa telefonda).
3. **Test raqami** — B ning raqami. Haqiqiy mijoz raqami emas.
4. CRM’da sotuvchi akkaunti va shu sotuvchiga biriktirilgan **test lead** (raqami = test raqami).
5. Telefonda internet, CRM sayti brauzerda ochiladi: https://aisales-iota.vercel.app (localhost emas).

---

## 3. Oddiy test ro‘yxati (telefonda bajariladi)

Har bir qadamdan keyin natijani 5-bo‘limdagi jadvalga yozing. Bajarilmasa — "FAIL" va nima ko‘ringanini yozing.

### A. Telefon haqida ma’lumot (2 daqiqa)
- [ ] Sozlamalar → Telefon haqida: **model** nomi
- [ ] **Android versiyasi**, Samsung bo‘lsa **One UI versiyasi**
- [ ] **Telefon ilovasi** qaysi: Samsung Phone / Google Phone (Телефон от Google) / boshqa
- [ ] **Operator** (Beeline, Ucell, Mobiuz, Uzmobile)
- [ ] **Dual-SIM**mi? Ikkita SIM bo‘lsa, qaysi SIM dan qo‘ng‘iroq qilinadi?

### B. Qo‘ng‘iroqni yozish sozlamasi (5 daqiqa)
- [ ] Telefon ilovasi → ⋮ → Sozlamalar → **"Qo‘ng‘iroqlarni yozib olish" (Call recording)** bormi? (Ha/Yo‘q)
- [ ] **Avtomatik yozish** bormi? Bo‘lsa, **faqat tanlangan raqamlar** uchun yoqish mumkinmi?
- [ ] Avtomatik yozishni **faqat test raqami uchun** yoqing. Barcha qo‘ng‘iroqlarni yozishni **yoqmang**.
- [ ] Yozish boshlanganda telefon ikkinchi tomonga **ovozli ogohlantirish** aytadimi? (Ha/Yo‘q)

### C. CRM tugmasi (3 daqiqa)
- [ ] Telefonda sotuvchi sifatida kiring, test leadni oching.
- [ ] "Qo‘ng‘iroq qilish" bosing → **terish oynasi** ochildimi va raqam **to‘g‘ri** (test raqami) chiqdimi?
- [ ] Hali qo‘ng‘iroqni boshlamang. CRM’da "ulandi" yoki "yozildi" degan narsa chiqmaganini tekshiring.
- [ ] Arxivlangan lead yoki noto‘g‘ri raqamli lead ochib ko‘ring → tugma **o‘chiq** va sabab yozilganmi?

### D. Haqiqiy suhbat (2 daqiqa)
- [ ] Terish oynasidan qo‘ng‘iroq qiling. B javob bersin.
- [ ] 20–30 soniya gaplashing. **A aytsin:** "Sinov bir, sotuvchi gapiryapti". **B aytsin:** "Sinov ikki, mijoz gapiryapti".
- [ ] Qo‘ng‘iroqni tugating.

### E. Yozuvni tekshirish (5 daqiqa)
- [ ] Yozuv **paydo bo‘ldimi**? Qayerda: telefon ilovasidagi qo‘ng‘iroq tarixida / "Mening fayllarim" → **Recordings / Call** papkasi / boshqa joy?
- [ ] Yozuvni tinglang: **ikkala ovoz** ham eshitiladimi? (A ovozi / B ovozi alohida belgilang)
- [ ] **Fayl turi** (m4a, mp3, amr, wav…) va **davomiyligi** (soniya)
- [ ] Fayl nomida **raqam yoki ism** bormi? (faqat "ha/yo‘q", raqamni yozmang)
- [ ] Faylni **tanlab ulashish** mumkinmi (Ulashish → Telegram/Drive)? Fayl menejerida ochiladimi?

### F. Qo‘shimcha holatlar (10 daqiqa, imkon bo‘lsa)
- [ ] **Javobsiz** qo‘ng‘iroq: B javob bermasin → yozuv yaratildimi?
- [ ] **Bekor qilingan**: chaqiruv boshlanishi bilan o‘chiring → yozuv bormi?
- [ ] **Boshqa SIM** (dual-SIM bo‘lsa): ikkinchi SIM dan → avtoyozuv ishladimi?
- [ ] **Bir raqamga ketma-ket 2 qo‘ng‘iroq** → ikkita alohida fayl bo‘ldimi?
- [ ] **CRM’dan tashqari** qo‘ng‘iroq (boshqa raqamga, faqat sintetik nazorat — haqiqiy shaxsiy suhbat emas) → yozildimi? (yozilmasligi kerak, agar faqat test raqami tanlangan bo‘lsa)

Tugagach: test raqami uchun avtoyozuvni **o‘chirib qo‘ying** (kerak bo‘lmasa) va test yozuvlarini telefondan o‘chiring.

---

## 4. Natijani qanday yuborish

Quyidagilarni yozib yuboring (audio va raqamni yubormang):
- A bo‘limidagi 5 ta javob
- B, C, D, E, F bo‘limlaridagi har bir qatorga: Ha / Yo‘q / PASS / FAIL va qisqa izoh
- Ixtiyoriy: sozlamalar va fayl papkasining **skrinshoti** (raqamlar yopilgan holda)

---

## 5. Natijalar jadvali

| Qurilma kodi | Model / OS | SIM | Terish | Avtoyozuv | Ikki ovoz | Faylga ruxsat | CRMga avtomatik bog‘lash | Natija |
|---|---|---|---|---|---|---|---|---|
| M01 | Aniqlanadi | — | — | — | — | — | — | NOT VERIFIED |

"CRMga avtomatik bog‘lash" bu bosqichda tekshirilmaydi: faylni olish va to‘g‘ri leadga ulash (5B) faqat 5A natijasiga qarab rejalashtiriladi.

### Holatlar

| Holat | Yozuv yaratildimi | Izoh |
|---|---|---|
| Javob berilgan | — | |
| Javobsiz | — | |
| Bekor qilingan | — | |
| Boshqa SIM | — | |
| Ketma-ket 2 qo‘ng‘iroq | — | |
| CRM’dan tashqari (sintetik) | — | |

---

## 6. Keyingi qadam (5A natijasidan keyin)

- Agar avtoyozuv ishlasa va ikkala ovoz eshitilsa → 5B: yozuv faylini qanday olish (Android ilova / fayl yuklash) va uni aynan shu leadga qanday bog‘lashni rejalashtirish.
- Agar ishlamasa → muqobil: boshqa telefon ilovasi, boshqa model yoki SIP/virtual raqam (pullik — alohida tasdiq kerak).
