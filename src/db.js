import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'ecovision.db');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export const now = () => new Date().toISOString();

export function normalizeStreet(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/['’‘`´ʻʼ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[,;.:]+$/, '')
    .trim();
}

export function extractStreet(address) {
  if (!address) return null;
  const first = String(address).split(',')[0].trim();
  return first || null;
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user','moderator','driver','admin')),
      district TEXT,
      mahalla TEXT,
      blocked INTEGER NOT NULL DEFAULT 0,
      truck_status TEXT NOT NULL DEFAULT 'available',
      truck_status_note TEXT,
      truck_status_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      color TEXT NOT NULL,
      emoji TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      photo TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      district TEXT,
      mahalla TEXT,
      address TEXT,
      street TEXT,
      street_norm TEXT,
      address_norm TEXT,
      status TEXT NOT NULL DEFAULT 'new'
        CHECK(status IN ('new','approved','in_progress','resolved','rejected')),
      moderation_note TEXT,
      duplicate_of INTEGER,
      rating INTEGER CHECK(rating IS NULL OR (rating >= 1 AND rating <= 5)),
      rating_comment TEXT,
      rated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      rated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS report_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      report_id INTEGER,
      title TEXT NOT NULL,
      body TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS street_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      street TEXT NOT NULL,
      street_norm TEXT NOT NULL,
      district TEXT,
      district_norm TEXT NOT NULL DEFAULT '',
      mahalla TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(district_norm, street_norm)
    );

    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
    CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_id);
    CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at);
    CREATE INDEX IF NOT EXISTS idx_events_report ON report_events(report_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read);
    CREATE INDEX IF NOT EXISTS idx_assign_driver ON street_assignments(driver_id);
    CREATE INDEX IF NOT EXISTS idx_assign_street ON street_assignments(street_norm);
  `);

  // Migatsiya: mavjud bazalarga baholash ustunlarini qo'shish (foydalanuvchi xabari
  // bajarilgandan keyin 1–5 ballik baho berdimi-yo'qligini saqlash uchun).
  const reportCols = db.prepare('PRAGMA table_info(reports)').all().map((c) => c.name);
  const addCol = (name, def) => {
    if (!reportCols.includes(name)) db.exec(`ALTER TABLE reports ADD COLUMN ${name} ${def}`);
  };
  addCol('rating', 'INTEGER CHECK(rating IS NULL OR (rating >= 1 AND rating <= 5))');
  addCol('rating_comment', 'TEXT');
  addCol('rated_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  addCol('rated_at', 'TEXT');
  addCol('street', 'TEXT');
  addCol('street_norm', 'TEXT');
  addCol('address_norm', 'TEXT');

  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  const addUserCol = (name, def) => {
    if (!userCols.includes(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def}`);
  };
  addUserCol('truck_status', "TEXT NOT NULL DEFAULT 'available'");
  addUserCol('truck_status_note', 'TEXT');
  addUserCol('truck_status_at', 'TEXT');

  // 10 ballikdan 5 ballikka o'tish: eski baholar (6–10) bir marta proporsional
  // kichraytiriladi (6->3, 7->4, 8->4, 9->5, 10->5). Faqat >5 bo'lganlar tegiladi,
  // shuning uchun keyingi ishga tushirishlarda baholar o'zgarmaydi.
  // Ko'cha ustunlarini mavjud xabarlar uchun to'ldirish (faqat bo'sh bo'lsa).
  const needStreet = db.prepare('SELECT id, address, street FROM reports WHERE street_norm IS NULL OR address_norm IS NULL').all();
  const updStreet = db.prepare('UPDATE reports SET street = ?, street_norm = ?, address_norm = ? WHERE id = ?');
  for (const r of needStreet) {
    const st = r.street || extractStreet(r.address);
    updStreet.run(st, st ? normalizeStreet(st) : null, r.address ? normalizeStreet(r.address) : null, r.id);
  }

  // Eski Toshkent tumanlari -> Toshkent shahri (hududlar endi respublika bo'yicha).
  const oldTashkentDistricts = ['Bektemir', 'Chilonzor', 'Mirobod', "Mirzo Ulug'bek", 'Olmazor', 'Sergeli', 'Shayxontohur', 'Uchtepa', 'Yakkasaroy', 'Yangihayot', 'Yunusobod'];
  const oldPlaceholders = oldTashkentDistricts.map(() => '?').join(', ');
  db.prepare(`UPDATE users SET district = 'Toshkent shahri' WHERE district IN (${oldPlaceholders})`).run(...oldTashkentDistricts);
  db.prepare(`UPDATE reports SET district = 'Toshkent shahri' WHERE district IN (${oldPlaceholders})`).run(...oldTashkentDistricts);
  try {
    db.prepare(`UPDATE street_assignments SET district = 'Toshkent shahri', district_norm = 'toshkent shahri' WHERE district IN (${oldPlaceholders})`).run(...oldTashkentDistricts);
  } catch {
    db.prepare(`DELETE FROM street_assignments WHERE district IN (${oldPlaceholders}) AND id NOT IN (SELECT MIN(id) FROM street_assignments WHERE district IN (${oldPlaceholders}) GROUP BY street_norm)`).run(...oldTashkentDistricts, ...oldTashkentDistricts);
    db.prepare(`UPDATE street_assignments SET district = 'Toshkent shahri', district_norm = 'toshkent shahri' WHERE district IN (${oldPlaceholders})`).run(...oldTashkentDistricts);
  }

  // Keraksiz ustunlarni olib tashlash (mavjud bazalar uchun).
  const colsNow = db.prepare('PRAGMA table_info(reports)').all().map((c) => c.name);
  if (colsNow.includes('spam_score')) db.exec('ALTER TABLE reports DROP COLUMN spam_score');
  if (colsNow.includes('spam_reasons')) db.exec('ALTER TABLE reports DROP COLUMN spam_reasons');

  const maxRating = db.prepare('SELECT MAX(rating) AS m FROM reports').get();
  if (maxRating && maxRating.m > 5) {
    db.exec('UPDATE reports SET rating = MIN(5, CAST(ROUND(rating / 2.0) AS INTEGER)) WHERE rating > 5');
  }
}

export const DEFAULT_CATEGORIES = [
  { key: 'waste', label: 'Chiqindi va axlat', color: '#f59e0b', emoji: '🗑️', sort: 1 },
  { key: 'water', label: 'Suv ifloslanishi', color: '#0ea5e9', emoji: '💧', sort: 2 },
  { key: 'air', label: 'Havo ifloslanishi', color: '#64748b', emoji: '🌫️', sort: 3 },
  { key: 'trees', label: 'Daraxtlarni kesish', color: '#16a34a', emoji: '🌳', sort: 4 },
  { key: 'soil', label: 'Tuproq ifloslanishi', color: '#a16207', emoji: '🟤', sort: 5 },
  { key: 'noise', label: 'Shovqin', color: '#8b5cf6', emoji: '🔊', sort: 6 },
  { key: 'other', label: 'Boshqa', color: '#14b8a6', emoji: '♻️', sort: 7 },
];

export const DISTRICTS = [
  'Qoraqalpog\'iston Respublikasi', 'Andijon viloyati', 'Buxoro viloyati', 'Farg\'ona viloyati',
  'Jizzax viloyati', 'Xorazm viloyati', 'Namangan viloyati', 'Navoiy viloyati',
  'Qashqadaryo viloyati', 'Samarqand viloyati', 'Surxondaryo viloyati', 'Sirdaryo viloyati',
  'Toshkent viloyati', 'Toshkent shahri',
];

export const REGIONS = DISTRICTS;

export function seedCategories() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
  if (count > 0) return;
  const ins = db.prepare('INSERT INTO categories (key, label, color, emoji, sort) VALUES (?, ?, ?, ?, ?)');
  for (const c of DEFAULT_CATEGORIES) ins.run(c.key, c.label, c.color, c.emoji, c.sort);
}

export function getCategories() {
  return db.prepare('SELECT * FROM categories ORDER BY sort, label').all();
}

export function logEvent(reportId, actorId, type, note = null) {
  db.prepare('INSERT INTO report_events (report_id, actor_id, type, note, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(reportId, actorId, type, note, now());
}

export function notify(userId, reportId, title, body) {
  const r = db.prepare('INSERT INTO notifications (user_id, report_id, title, body, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, reportId, title, body, now());
  return r.lastInsertRowid;
}

export function parseReasons(raw) {
  try { return JSON.parse(raw || '[]'); } catch { return []; }
}
