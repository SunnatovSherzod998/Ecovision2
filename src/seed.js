import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initSchema, seedCategories, now, normalizeStreet, extractStreet, UPLOAD_DIR } from './db.js';
import { hashPassword } from './auth.js';

const __filename = fileURLToPath(import.meta.url);

const day = 864e5;
const ago = (days, hours = 0) => new Date(Date.now() - days * day - hours * 3600e3).toISOString();

const USERS = [
  { name: 'Dilnoza Karimova', email: 'admin@ecovision.uz', password: 'admin123', role: 'admin', phone: '+998 90 100 10 01', district: 'Toshkent shahri', mahalla: 'Yunusobod-4' },
  { name: 'Jasur Toshmatov', email: 'moderator@ecovision.uz', password: 'mod123', role: 'moderator', phone: '+998 91 200 20 02', district: 'Toshkent shahri', mahalla: 'Mirobod-2' },
  { name: 'Bekzod Rahimov', email: 'driver@ecovision.uz', password: 'driver123', role: 'driver', phone: '+998 93 300 30 03', district: 'Toshkent shahri', mahalla: 'Yunusobod-11' },
  { name: 'Shoxrux Ismoilov', email: 'driver2@ecovision.uz', password: 'driver123', role: 'driver', phone: '+998 94 400 40 04', district: 'Toshkent shahri', mahalla: 'Chilonzor-8' },
  { name: 'Aziza Yusupova', email: 'aziza@ecovision.uz', password: 'user123', role: 'user', phone: '+998 97 555 12 34', district: 'Toshkent shahri', mahalla: 'Chilonzor-9' },
  { name: 'Sardor Aliyev', email: 'sardor@ecovision.uz', password: 'user123', role: 'user', phone: '+998 90 777 56 78', district: 'Toshkent shahri', mahalla: 'Yunusobod-4' },
  { name: 'Malika Nazarova', email: 'malika@ecovision.uz', password: 'user123', role: 'user', phone: '+998 99 111 22 33', district: 'Toshkent shahri', mahalla: 'Buyuk Ipak Yo\'li' },
  { name: 'Rustam Qodirov', email: 'rustam@ecovision.uz', password: 'user123', role: 'user', phone: '+998 88 222 33 44', district: 'Toshkent shahri', mahalla: 'Sergeli-6' },
];

const CATEGORY_ART = {
  waste: { emoji: '🗑️', from: '#f59e0b', to: '#b45309', label: 'Chiqindi va axlat' },
  water: { emoji: '💧', from: '#0ea5e9', to: '#075985', label: 'Suv ifloslanishi' },
  air: { emoji: '🌫️', from: '#64748b', to: '#334155', label: 'Havo ifloslanishi' },
  trees: { emoji: '🌳', from: '#16a34a', to: '#14532d', label: 'Daraxtlarni kesish' },
  soil: { emoji: '🟤', from: '#a16207', to: '#713f12', label: 'Tuproq ifloslanishi' },
  noise: { emoji: '🔊', from: '#8b5cf6', to: '#4c1d95', label: 'Shovqin' },
  other: { emoji: '♻️', from: '#14b8a6', to: '#115e59', label: 'Boshqa' },
};

function demoPhoto(id, category, district) {
  const art = CATEGORY_ART[category] || CATEGORY_ART.other;
  const file = `demo_${id}.svg`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${art.from}"/><stop offset="1" stop-color="${art.to}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.7" cy="0.25" r="0.8">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="960" height="640" fill="url(#g)"/>
  <rect width="960" height="640" fill="url(#glow)"/>
  <circle cx="120" cy="540" r="220" fill="#ffffff" opacity="0.07"/>
  <circle cx="820" cy="120" r="160" fill="#ffffff" opacity="0.08"/>
  <g opacity="0.16" fill="none" stroke="#ffffff" stroke-width="2">
    <path d="M0 470 Q240 380 480 460 T960 430"/><path d="M0 510 Q240 420 480 500 T960 470"/>
  </g>
  <text x="70" y="120" font-size="34" font-family="Segoe UI, sans-serif" fill="#ffffff" opacity="0.9" font-weight="700">EcoVision</text>
  <text x="70" y="158" font-size="18" font-family="Segoe UI, sans-serif" fill="#ffffff" opacity="0.7">Fuqaro xabari · ${district}</text>
  <text x="480" y="360" font-size="190" text-anchor="middle" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">${art.emoji}</text>
  <text x="480" y="470" font-size="34" text-anchor="middle" font-family="Segoe UI, sans-serif" fill="#ffffff" font-weight="700">${art.label}</text>
  <text x="480" y="510" font-size="20" text-anchor="middle" font-family="Segoe UI, sans-serif" fill="#ffffff" opacity="0.75">Xabar #${id} · demo foto</text>
</svg>`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), svg);
  return `/uploads/${file}`;
}

const REPORTS = [
  {
    user: 4, category: 'waste', status: 'approved', days: 1, hours: 3,
    district: 'Toshkent shahri', mahalla: 'Chilonzor-9', address: 'Chilonzor 9-mavze, 12-uy yonida',
    lat: 41.2756, lng: 69.2036,
    description: 'Chilonzor 9-mavzesidagi 12-uy yonida axlat konteynerlari to\'lib ketgan. Atrofga yoqimsiz hid tarqalmoqda, axlat yerda yotibdi. Iltimos, tezda olib ketilsin.',
  },
  {
    user: 5, category: 'trees', status: 'in_progress', days: 2, hours: 5,
    district: 'Toshkent shahri', mahalla: 'Yunusobod-4', address: 'Yunusobod 4-mavze, 17-uy yonidagi bog\'',
    lat: 41.3592, lng: 69.2887,
    description: 'Bog\'da 3 ta katta daraxt ruxsatsiz kesilmoqda. Hech qanday ruxsatnoma ko\'rsatilmadi. Kesish ishlari ertalabdan boshlangan.',
  },
  {
    user: 6, category: 'air', status: 'approved', days: 2, hours: 1,
    district: 'Toshkent shahri', mahalla: 'Mirobod-2', address: 'Afrosiyob ko\'chasi, 8-uy',
    lat: 41.2927, lng: 69.2685,
    description: 'Ko\'chada qurilish changi va beton aralashtirish joyidan chiqayotgan chang havoni juda ifloslantirmoqda. Yonidagi bolalar bog\'chasi ham zarar ko\'rmoqda.',
  },
  {
    user: 4, category: 'waste', status: 'new', days: 0, hours: 4,
    district: 'Toshkent shahri', mahalla: 'Yakkasaroy-5', address: 'Bobur ko\'chasi, 45-uy',
    lat: 41.2865, lng: 69.2521,
    description: 'Bobur ko\'chasidagi 45-uy hovlisida eski mebel va qurilish chiqindilari tashlab ketilgan. Hovli yo\'lagi to\'liq to\'sib qo\'yilgan.',
  },
  {
    user: 5, category: 'waste', status: 'resolved', days: 7, hours: 2, rating: 5,
    ratingComment: 'Tez va toza bajarildi, rahmat!',
    district: 'Toshkent shahri', mahalla: 'Chorsu', address: 'Navoiy ko\'chasi, Chorsu bozori yaqinida',
    lat: 41.3263, lng: 69.2367,
    description: 'Bozor yonidagi ariq ichi polietilen paketlar va sabzavot chiqindilari bilan to\'lgan. Suv oqimi to\'silib, sassiq hid paydo bo\'lgan.',
  },
  {
    user: 6, category: 'water', status: 'approved', days: 3, hours: 7,
    district: 'Toshkent shahri', mahalla: 'Buyuk Ipak Yo\'li', address: 'Buyuk Ipak Yo\'li ko\'chasi, 112-uy',
    lat: 41.3245, lng: 69.3345,
    description: 'Ko\'p qavatli uy yonidagi quvurdan oqova suv chiqib, yo\'lka bo\'ylab oqmoqda. Suv yashil rangda va juda sassiq.',
  },
  {
    user: 7, category: 'waste', status: 'in_progress', days: 4, hours: 1,
    district: 'Toshkent shahri', mahalla: 'Sergeli-6', address: 'Sergeli 6-mavze, 23-uy',
    lat: 41.2258, lng: 69.2196,
    description: 'Sergeli 6-mavzesida axlat mashinasi bir haftadan beri kelmayapti. Konteyner atrofi chiqindilar bilan to\'lgan, itlar va qushlar tarqatmoqda.',
  },
  {
    user: 4, category: 'noise', status: 'new', days: 0, hours: 2,
    district: 'Toshkent shahri', mahalla: 'Uchtepa-2', address: 'Uchtepa 2-mavze, 5-uy',
    lat: 41.2635, lng: 69.1749,
    description: 'Kechasi soat 23:00 dan keyin yerto\'ladagi ustaxona shovqin qilmoqda. Bolalar uxlay olmayapti, bir necha marta ogohlantirilgan.',
  },
  {
    user: 7, category: 'soil', status: 'resolved', days: 8, hours: 3, rating: 4,
    ratingComment: 'Yer tozalandi, lekin biroz vaqt ketdi.',
    district: 'Toshkent shahri', mahalla: 'Olmazor', address: 'Olmazor ko\'chasi, 78-uy yonidagi bo\'sh yer',
    lat: 41.3483, lng: 69.2172,
    description: 'Bo\'sh yer maydoniga qurilish chiqindilari va ishlatilgan moylar tashlangan. Tuproqqa singib, o\'simliklar qurib qolgan.',
  },
  {
    user: 5, category: 'air', status: 'rejected', days: 5, hours: 6, reject: 'duplicate', duplicateOf: 3,
    district: 'Toshkent shahri', mahalla: 'Mirobod-2', address: 'Afrosiyob ko\'chasi, 8-uy',
    lat: 41.2931, lng: 69.2690,
    description: 'Afrosiyob ko\'chasi 8-uy yonida qurilish changi ko\'tarilmoqda, havo juda iflos.',
    note: '#3 xabar bilan bir xil joy va muammo. Takroriy xabar.',
  },
  {
    user: 6, category: 'waste', status: 'approved', days: 6, hours: 4,
    district: 'Toshkent shahri', mahalla: 'Yangihayot-8', address: 'Yangihayot 8-mavze, 14-uy',
    lat: 41.2126, lng: 69.1612,
    description: 'Yangi qurilgan uylar yonida qurilish chiqindilari uchun maxsus joy yo\'q. Axlat ochiq maydonda yig\'ilib, shamol tarqatmoqda.',
  },
  {
    user: 5, category: 'trees', status: 'new', days: 1, hours: 8,
    district: 'Toshkent shahri', mahalla: 'Yunusobod-11', address: 'Amir Temur shoh ko\'chasi, 107-uy',
    lat: 41.3403, lng: 69.2846,
    description: 'Amir Temur shoh ko\'chasi bo\'yidagi yosh daraxtlarning po\'stlog\'i shikastlangan, ba\'zilari qurib qolgan. Parvarish va sug\'orish kerak.',
  },
  {
    user: 7, category: 'water', status: 'resolved', days: 10, hours: 5, rating: 5,
    ratingComment: 'Muammo to\'liq hal qilindi, juda yaxshi!',
    district: 'Toshkent shahri', mahalla: 'Chilonzor-8', address: 'Bunyodkor shoh ko\'chasi, 12-uy',
    lat: 41.2831, lng: 69.1859,
    description: 'Hovli ichidagi kanalizatsiya qudug\'i ochiq qolgan. Yomg\'irdan keyin oqova suv hovliga chiqib, bolalar o\'ynaydigan maydonni bosgan.',
  },
  {
    user: 4, category: 'other', status: 'approved', days: 5, hours: 2,
    district: 'Toshkent shahri', mahalla: 'Yakkasaroy-3', address: 'Shota Rustaveli ko\'chasi, 24-uy',
    lat: 41.2803, lng: 69.2595,
    description: 'Hovlidagi eski transformator yonida o\'t qoldiqlari va kuygan rezina hid tarqatmoqda. Yong\'in xavfi bor.',
  },
  {
    user: 6, category: 'waste', status: 'rejected', days: 3, hours: 9, reject: 'rejected',
    district: 'Toshkent shahri', mahalla: 'Universitet', address: 'Universitet ko\'chasi, 4-uy',
    lat: 41.3435, lng: 69.3268,
    description: 'TEST TEST hammaga bonus! http://example.com/promo ga o\'ting va pul ishlang!!!',
    note: 'Reklama va mazmunsiz matn.',
  },
  {
    user: 4, category: 'air', status: 'approved', days: 2, hours: 11,
    district: 'Toshkent shahri', mahalla: 'Fidokor', address: 'Fidokor ko\'chasi, 30-uy',
    lat: 41.2891, lng: 69.2748,
    description: 'Kechki payt qo\'shni hovlida plastik va rezina chiqindilar yoqilmoqda. Qora tutun butun ko\'chaga tarqalmoqda, nafas olish qiyin.',
  },
  {
    user: 5, category: 'other', status: 'new', days: 0, hours: 1,
    district: 'Toshkent shahri', mahalla: 'Yunusobod-4', address: 'Yunusobod 4-mavze, 19-uy',
    lat: 41.3581, lng: 69.2879,
    description: 'TEST TEST TEST asdf asdf qwerty 123456',
    note: null,
  },
  {
    user: 5, category: 'waste', status: 'new', days: 0, hours: 1,
    district: 'Toshkent shahri', mahalla: 'Chilonzor-9', address: 'Chilonzor 9-mavze, 12-uy yonida',
    lat: 41.2759, lng: 69.2041,
    description: 'Chilonzor 9-mavze 12-uy yonida axlat yig\'ilib qolgan, tezda olib ketish kerak. Atrofda juda ko\'p chiqindi bor.',
  },
];

function reset() {
  db.exec(`
    DELETE FROM street_assignments; DELETE FROM notifications; DELETE FROM report_events; DELETE FROM reports;
    DELETE FROM sessions; DELETE FROM users; DELETE FROM categories;
  `);
  for (const f of fs.readdirSync(UPLOAD_DIR)) {
    if (f.startsWith('demo_')) {
      try { fs.unlinkSync(path.join(UPLOAD_DIR, f)); } catch { /* ignore */ }
    }
  }
}

function createUser(u) {
  const r = db.prepare(`
    INSERT INTO users (name, email, phone, password_hash, role, district, mahalla, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(u.name, u.email, u.phone, hashPassword(u.password), u.role, u.district, u.mahalla, ago(30));
  return Number(r.lastInsertRowid);
}

export function seedDemoData() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return false;

  const userIds = USERS.map(createUser);
  const staffMod = userIds[1];
  const staffAdmin = userIds[0];

  const seedAssignments = [
    { driver: userIds[2], street: 'Yunusobod 4-mavze', district: 'Toshkent shahri', mahalla: 'Yunusobod-4' },
    { driver: userIds[3], street: 'Chilonzor 9-mavze', district: 'Toshkent shahri', mahalla: 'Chilonzor-9' },
  ];
  const insAssign = db.prepare(`
    INSERT INTO street_assignments (driver_id, street, street_norm, district, district_norm, mahalla, active, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);
  for (const a of seedAssignments) {
    insAssign.run(a.driver, a.street, normalizeStreet(a.street), a.district, normalizeStreet(a.district), a.mahalla, staffMod, ago(2), ago(2));
  }

  let i = 0;
  for (const rep of REPORTS) {
    i++;
    const photo = demoPhoto(i, rep.category, rep.district);
    const createdAt = ago(rep.days, rep.hours);
    const updatedAt = rep.status === 'new' ? createdAt : ago(Math.max(0, rep.days - 1), rep.hours);
    const resolvedAt = rep.status === 'resolved' ? ago(Math.max(0, rep.days - 2), rep.hours) : null;
    const duplicateOf = rep.duplicateOf || null;
    const note = rep.note || null;

    const rating = rep.status === 'resolved' && rep.rating ? rep.rating : null;
    const ratedAt = rating ? new Date(new Date(resolvedAt).getTime() + 2 * 3600e3).toISOString() : null;
    const street = extractStreet(rep.address);
    const ins = db.prepare(`
      INSERT INTO reports (user_id, category, description, photo, lat, lng, district, mahalla, address, street, street_norm, address_norm,
        status, moderation_note, duplicate_of, rating, rating_comment,
        rated_by, rated_at, created_at, updated_at, resolved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userIds[rep.user], rep.category, rep.description, photo, rep.lat, rep.lng, rep.district, rep.mahalla,
      rep.address, street, street ? normalizeStreet(street) : null, rep.address ? normalizeStreet(rep.address) : null,
      rep.status, note, duplicateOf, rating,
      rating ? (rep.ratingComment || null) : null, rating ? userIds[rep.user] : null, ratedAt,
      createdAt, updatedAt, resolvedAt);
    const id = Number(ins.lastInsertRowid);

    const ev = (type, actor, evNote, at) => db.prepare(
      'INSERT INTO report_events (report_id, actor_id, type, note, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, actor, type, evNote, at);

    ev('created', userIds[rep.user], 'Xabar yuborildi', createdAt);
    if (['approved', 'in_progress', 'resolved'].includes(rep.status)) {
      ev('approved', staffMod, 'Moderator tomonidan tasdiqlandi', ago(Math.max(0, rep.days - 0.2), rep.hours));
      db.prepare('INSERT INTO notifications (user_id, report_id, title, body, read, created_at) VALUES (?, ?, ?, ?, 1, ?)')
        .run(userIds[rep.user], id, 'Xabaringiz tasdiqlandi', `#${id} xabar moderatsiyadan o'tdi`, updatedAt);
    }
    if (rep.status === 'in_progress') {
      ev('in_progress', staffAdmin, 'Ish boshlandi', ago(Math.max(0, rep.days - 0.6), rep.hours));
    }
    if (rep.status === 'resolved') {
      ev('in_progress', staffAdmin, 'Ish boshlandi', ago(Math.max(0, rep.days - 0.6), rep.hours));
      ev('resolved', staffAdmin, 'Muammo bartaraf etildi', resolvedAt);
      db.prepare('INSERT INTO notifications (user_id, report_id, title, body, read, created_at) VALUES (?, ?, ?, ?, 0, ?)')
        .run(userIds[rep.user], id, 'Muammo hal qilindi', `#${id} — rahmat, xabaringiz yordam berdi!`, resolvedAt);
      if (rating) {
        ev('rated', userIds[rep.user], rep.ratingComment ? `${rating}/5 — ${rep.ratingComment}` : `${rating}/5 baho berildi`, ratedAt);
      }
    }
    if (rep.status === 'rejected') {
      ev(rep.reject === 'duplicate' ? 'duplicate' : 'rejected', staffMod, note, updatedAt);
      db.prepare('INSERT INTO notifications (user_id, report_id, title, body, read, created_at) VALUES (?, ?, ?, ?, 0, ?)')
        .run(userIds[rep.user], id, rep.reject === 'duplicate' ? 'Xabar takroriy deb belgilandi' : 'Xabar rad etildi', note, updatedAt);
    }
  }

  console.log(`  Demo ma'lumotlar qo'shildi: ${USERS.length} foydalanuvchi, ${REPORTS.length} xabar`);
  return true;
}

export function ensureSeed() {
  initSchema();
  seedCategories();
  return seedDemoData();
}

if (process.argv[1] === __filename) {
  initSchema();
  if (process.argv.includes('--reset')) reset();
  seedCategories();
  const created = seedDemoData();
  if (!created) console.log('  Ma\'lumotlar allaqachon mavjud. Reset uchun: npm run seed');
  process.exit(0);
}
