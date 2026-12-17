# EcoVision 🌿

**EcoVision** — O'zbekiston hududlari va mahallalaridagi ekologik muammolarni (axlat, suv va havo ifloslanishi, daraxtlarni kesish, shovqin va boshqalar) xaritada qayd etish, moderatsiya qilish va bartaraf etilishini kuzatish uchun veb-platforma. Interfeys to'liq **o'zbek tilida**.

## Texnologiyalar

- **Backend:** Node.js (`node:http`) + o'rnatilgan `node:sqlite` (`DatabaseSync`) — hech qanday tashqi npm paket talab qilinmaydi.
- **Frontend:** sof JavaScript (ES modullari), hash-routing, o'z CSS dizayn tizimi, Leaflet 1.9.4 (loyiha ichida `public/vendor/leaflet/`).
- **Xarita:** OpenStreetMap plitkalari; manzilni aniqlash uchun Nominatim (ixtiyoriy, internet bo'lmasa ham qo'lda kiritish mumkin).
- **Real vaqt:** Server-Sent Events (`/api/events`) — yangi xabarlar, moderatsiya natijalari va haydovchiga kelgan vazifalar bir zumda yetib boradi.
- **Autentifikatsiya:** scrypt bilan xeshlangan parollar, HttpOnly cookie (`eco_sid`), 14 kunlik sessiyalar, rolga asoslangan ruxsatlar serverda tekshiriladi.

## Ishga tushirish

Talab: **Node.js 22.5+** (loyiha Node 26 muhitida sinovdan o'tgan).

```bash
node server.js
# yoki
npm start
```

So'ng brauzerda **http://localhost:3000** manzilini oching. Bo'sh ma'lumotlar bazasi birinchi ishga tushirishda avtomatik demo ma'lumotlar bilan to'ldiriladi (8 foydalanuvchi, 18 xabar).

Muhit o'zgaruvchilari: `PORT` (standart `3000`).

Ma'lumotlarni tozalab, qaytadan demo holatga keltirish:

```bash
npm run seed        # node src/seed.js --reset
```

## Demo hisoblar

Kirish uchun email va parolni qo'lda kiriting (quyidagi jadval). Server ishga tushganda demo hisoblar konsolda ham chiqadi.

| Rol | Email | Parol |
|---|---|---|
| Aholi (foydalanuvchi) | `aziza@ecovision.uz` | `user123` |
| Aholi | `sardor@ecovision.uz` | `user123` |
| Aholi | `malika@ecovision.uz` | `user123` |
| Aholi | `rustam@ecovision.uz` | `user123` |
| Moderator | `moderator@ecovision.uz` | `mod123` |
| Haydovchi | `driver@ecovision.uz` | `driver123` |
| Haydovchi | `driver2@ecovision.uz` | `driver123` |
| Administrator | `admin@ecovision.uz` | `admin123` |

> Topshiriqda 3 ta rol (Aholi, Moderator, Haydovchi) ko'rsatilgan edi. Tizimning to'liq ishlashi uchun 4-rol — **Administrator** — qo'shildi: u statistika, foydalanuvchilar, kategoriyalar va CSV eksportni boshqaradi.

## Rollar va huquqlar

### 👤 Aholi (foydalanuvchi)
- Ro'yxatdan o'tish / kirish.
- Xarita va ro'yxatdan faqat moderator tasdiqlagan (hamda jarayondagi va hal qilingan) muammolarni ko'rish.
- Saytga kirganda brauzer **joylashuvni so'raydi** (ruxsat dialogi); berilsa, nuqta xaritada belgilanadi va marshrut aynan shu yerdan chiziladi. Xarita burchagidagi «Mening joylashuvim» tugmasi bilan joylashuvni keyinroq ham olish mumkin.
- Xaritada muammo tanlanganda (marker yoki ro'yxatdan) **marshrut (yo'nalish)** chiziladi: foydalanuvchi joylashuvidan (GPS ruxsat bo'lmasa xarita markazidan) muammogacha yo'llar bo'ylab (OSRM), panelda masofa va taxminiy vaqt chiqadi; internet bo'lmasa taxminiy to'g'ri chiziq chiziladi. Paneldan xabar tafsilotini ochish yoki Google Maps marshrutini ochish mumkin.
- Yangi xabar yuborish: **kategoriya → rasm (kamera/galereya) → tavsif → xaritadan joy tanlash** (tuman, mahalla, manzil avtomatik aniqlanadi, qo'lda ham tuzatish mumkin). Xabar avval moderatsiya navbatiga tushadi — xaritada faqat moderator tasdiqlagach chiqadi.
- Rasm brauzerda avtomatik siqiladi (maks. 1280px, JPEG), serverda sehrli baytlar va hajm tekshiriladi.
- «Mening xabarlarim» bo'limida har bir xabar holatini bosqichma-bosqich kuzatish: **Yuborildi → Tasdiqlandi → Jarayonda → Hal qilindi** (yoki rad etilgan bo'lsa sababi).
- Holat o'zgarganda bildirishnomalar (qo'ng'iroq ikonkasi) oladi.
- **5 ballik baholash:** muammo hal qilingach (status `resolved`), muallif bajarilgan ishni 1–5 ballik tizimda baholaydi (ixtiyoriy izoh bilan). Baho kartochkalarda, xabar tafsilotida va administrator statistikasida (o'rtacha baho) ko'rinadi.

### 🛡️ Moderator
- Moderatsiya navbati: qidiruv va kategoriya bo'yicha filtr.
- Har bir xabar uchun batafsil ko'rinish: rasm, tavsif, muallif ma'lumotlari, xarita, harakatlar tarixi.
- Amallar: **Tasdiqlash**, **Rad etish** (izoh majburiy), **Takroriy** (asl xabarni tanlash), **Ishni boshlash**, **Hal qilindi**, **Qayta ko'rib chiqish**.
- Yangi xabarlar (`new`) tasdiqlangunicha xaritada — muallifning o'z xaritasi bo'limida ham — ko'rinmaydi; tasdiqlangach jamoatchilik xaritasiga va haydovchilar xaritasiga qo'shiladi.
- Hal qilingan ishlar muallif tomonidan 1–5 baholanganda, baho va izoh moderator ko'rinishida ham chiqadi.
- «Takroriy» amalida asl xabarning ID si ko'rsatiladi; xabar rad etilganlar qatoriga o'tadi va asl xabarga havola qo'yiladi.
- **Ko'chalar va haydovchilar** sahifasida har bir ko'chaga bitta haydovchi biriktiradi. Haydovchi faqat o'z ko'chasidagi vazifalarni ko'radi; uning mashina holati (masalan, «mashina to'ldi») shu sahifada real vaqtda yangilanadi. Shu sahifadan moderator yangi haydovchi ham qo'sha oladi (faqat haydovchi roli).
- Barcha xabarlar ro'yxati va xarita.

### 🚚 Haydovchi
- Faqat **xarita va tasdiqlangan / jarayondagi vazifalar** ro'yxati (faqat o'qish uchun).
- Xabar yuborish, navbat va admin bo'limlariga kirish taqiqlanadi (serverda ham, interfeysda ham).
- Yangi vazifa tasdiqlanishi bilan: ovozli signal, toast bildirishnomasi, vazifa kartasi avtomatik ochiladi va xarita shu joyga yaqinlashadi.
- Vazifa tanlanganda xaritada unga **marshrut** (yo'llar bo'ylab chiziq, boshlang'ich nuqta, masofa va taxminiy vaqt) chiziladi; amalga oshirish uchun Google Maps orqali marshrut ochish havolasi ham bor.
- **Mashina holatini o'zi belgilaydi:** Tayyor (bo'sh), Ishda, **Mashina to'ldi**, Bo'shatishga ketmoqda, Navbatchi emas (ixtiyoriy izoh bilan). Holat moderator va administratorlarga darhol yetadi.

### ⚙️ Administrator
- Umumiy statistika paneli: jami/hal qilingan xabarlar, haftalik faollik diagrammasi, kategoriyalar va tumanlar kesimi, o'rtacha hal qilish vaqti, bajarilgan ishlarga berilgan o'rtacha 5 ballik baho, so'nggi xabarlar.
- Foydalanuvchilarni boshqarish: qidiruv, rolni o'zgartirish, bloklash/blokdan chiqarish, yangi foydalanuvchi qo'shish.
- Kategoriyalarni boshqarish: qo'shish, rang/nomini o'zgartirish, faol/nofaol qilish.
- Xabarlarni CSV formatida eksport qilish.

## Loyiha tuzilishi

```
ecovision/
├─ server.js              # HTTP server, REST API, SSE, statik fayllar
├─ package.json
├─ src/
│  ├─ db.js               # SQLite sxemasi, kategoriyalar, hududlar, yordamchilar
│  ├─ auth.js             # scrypt, sessiyalar, cookie
│  └─ seed.js             # demo ma'lumotlar (foydalanuvchilar, xabarlar, rasmlar)
├─ public/
│  ├─ index.html
│  ├─ css/styles.css      # dizayn tizimi, moslashuvchan (mobil) ko'rinish
│  ├─ js/
│  │  ├─ core.js          # API yordamchisi, holat, ikonkalar, toast, modal, badge
│  │  ├─ map.js           # Leaflet xaritasi, markerlar, geokodlash
│  │  ├─ reports.js       # xabar formasi, batafsil/moderatsiya draweri
│  │  ├─ views.js         # kirish, sahifa qobig'i, barcha rol panellari
│  │  └─ app.js           # ishga tushirish, routing, SSE, rollar himoyasi
│  └─ vendor/leaflet/     # Leaflet 1.9.4
└─ data/                  # SQLite bazasi (ecovision.db) va yuklangan rasmlar (uploads/)
```

## Asosiy API endpointlar

| Metod | Yo'l | Tavsif |
|---|---|---|
| `POST` | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | Ro'yxatdan o'tish, kirish, chiqish |
| `GET` | `/api/auth/me`, `/api/meta` | Joriy foydalanuvchi, kategoriyalar/tumanlar/holatlar |
| `GET` | `/api/reports?scope=map\|mine\|queue\|driver` | Rolga mos xabarlar ro'yxati |
| `POST` | `/api/reports` | Yangi xabar (faqat aholi; haydovchiga taqiqlangan) |
| `GET` | `/api/reports/:id` | Xabar tafsilotlari va tarixi |
| `POST` | `/api/reports/:id/moderate` | `approve`, `reject`, `duplicate`, `in_progress`, `resolved`, `reopen` |
| `POST` | `/api/reports/:id/rate` | Bajarilgan ishni muallif 1–5 baholash (`{ rating, comment? }`; faqat hal qilingan ish, bir marta) |
| `GET/POST` | `/api/notifications`, `/api/notifications/read` | Bildirishnomalar |
| `GET/POST` | `/api/assignments` | Ko'chaga haydovchi biriktirish (moderator/admin) |
| `DELETE` | `/api/assignments/:id` | Biriktiruvni o'chirish |
| `POST` | `/api/drivers` | Yangi haydovchi qo'shish (moderator/admin) |
| `GET` | `/api/streets` | Ko'chalar va ochiq vazifalar (moderator/admin) |
| `GET/PATCH` | `/api/driver/me`, `/api/driver/status` | Haydovchining ko'chalari va mashina holati |
| `GET` | `/api/admin/overview`, `/api/admin/users`, `/api/admin/export.csv` | Administrator statistikasi va boshqaruvi |
| `PATCH/POST` | `/api/admin/users/:id`, `/api/admin/categories` | Foydalanuvchi va kategoriyalarni tahrirlash |
| `GET` | `/api/events` | SSE real vaqt oqimi |

## Eslatmalar

- Xarita plitkalari va manzilni aniqlash uchun internet aloqasi kerak; aloqa bo'lmasa xarita o'rniga ogohlantirish chiqadi, qolgan funksiyalar ishlayveradi.
- `data/` papkasida baza va yuklangan rasmlar saqlanadi — zaxira nusxa uchun shu papkani ko'chirib olish kifoya.
- Demo rasmlar SVG ko'rinishida generatsiya qilingan (`data/uploads/demo_*.svg`).
#   E c o v i s i o n  
 #   E c c o v i s i o n  
 