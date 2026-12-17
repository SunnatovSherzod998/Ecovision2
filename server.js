import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  db, initSchema, seedCategories, getCategories, now, logEvent, notify,
  parseReasons, normalizeStreet, extractStreet, ROOT, UPLOAD_DIR, DEFAULT_CATEGORIES, DISTRICTS,
} from './src/db.js';
import { ensureSeed } from './src/seed.js';
import {
  hashPassword, verifyPassword, createSession, destroySession, getUserByToken,
  publicUser, cookieHeader, SESSION_MAX_AGE, getToken,
} from './src/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);

initSchema();
seedCategories();
ensureSeed();

const STATUSES = ['new', 'approved', 'in_progress', 'resolved', 'rejected'];
const STATUS_LABELS = {
  new: 'Yangi', approved: 'Tasdiqlangan', in_progress: 'Bartaraf etilmoqda',
  resolved: 'Hal qilindi', rejected: 'Rad etilgan',
};

const DRIVER_STATUSES = ['available', 'working', 'full', 'emptying', 'off_duty'];
const DRIVER_STATUS_LABELS = {
  available: "Tayyor (bo'sh)",
  working: 'Ishda',
  full: "Mashina to'ldi",
  emptying: "Bo'shatishga ketmoqda",
  off_duty: 'Navbatchi emas',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const json = (res, status, data, headers = {}) => {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
};

const ok = (res, data = {}) => json(res, 200, { ok: true, ...data });
const fail = (res, status, message, extra = {}) => json(res, status, { ok: false, error: message, ...extra });

function readBody(req, limit = 9 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('So\'rov hajmi juda katta'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(Object.assign(new Error('JSON formati noto\'g\'ri'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

/* ------------------------------- auth helpers ------------------------------ */

function auth(req, url) {
  const token = getToken(req, url);
  const user = getUserByToken(token);
  return { token, user };
}

function requireAuth(ctx, res) {
  if (!ctx.user) { fail(res, 401, 'Avval tizimga kiring'); return false; }
  if (ctx.user.blocked) { fail(res, 403, 'Hisobingiz bloklangan'); return false; }
  return true;
}

function requireRole(ctx, res, roles) {
  if (!requireAuth(ctx, res)) return false;
  if (!roles.includes(ctx.user.role)) { fail(res, 403, 'Bu amal uchun ruxsat yo\'q'); return false; }
  return true;
}

/* --------------------------------- helpers -------------------------------- */

function getCategoryMap() {
  const map = new Map();
  for (const c of getCategories()) map.set(c.key, c);
  return map;
}

function getDriverAssignments(driverId) {
  return db.prepare('SELECT * FROM street_assignments WHERE driver_id = ? AND active = 1 ORDER BY district_norm, street').all(driverId);
}

function reportMatchesAssignment(r, a) {
  if (!r || !a) return false;
  if (a.district && r.district && a.district !== r.district) return false;
  const aNorm = a.street_norm || normalizeStreet(a.street);
  if (!aNorm) return false;
  const sNorm = r.street_norm || normalizeStreet(r.street || extractStreet(r.address));
  if (sNorm && sNorm === aNorm) return true;
  const addrNorm = r.address_norm || normalizeStreet(r.address);
  return !!addrNorm && addrNorm.includes(aNorm);
}

function driversForReport(r) {
  const assigns = db.prepare('SELECT * FROM street_assignments WHERE active = 1').all();
  const users = db.prepare("SELECT id, name, email, role FROM users WHERE role = 'driver'").all();
  const byId = new Map(users.map((u) => [u.id, u]));
  const out = new Map();
  for (const a of assigns) {
    if (!reportMatchesAssignment(r, a)) continue;
    const u = byId.get(a.driver_id);
    if (u) out.set(u.id, u);
  }
  return [...out.values()];
}

function driverReportWhere(driverId) {
  const assigns = getDriverAssignments(driverId);
  if (!assigns.length) return { sql: '1 = 0', params: [] };
  const clauses = [];
  const params = [];
  for (const a of assigns) {
    clauses.push("EXISTS (SELECT 1 FROM street_assignments a WHERE a.id = ? AND a.active = 1 AND (a.street_norm = r.street_norm OR (r.address_norm IS NOT NULL AND r.address_norm LIKE '%' || a.street_norm || '%')) AND (a.district IS NULL OR a.district = '' OR r.district IS NULL OR a.district = r.district))");
    params.push(a.id);
  }
  return { sql: `(${clauses.join(' OR ')})`, params };
}

function countOpenForAssignment(a) {
  const rows = db.prepare("SELECT district, street, street_norm, address, address_norm FROM reports WHERE status IN ('approved','in_progress')").all();
  return rows.filter((r) => reportMatchesAssignment(r, a)).length;
}

function serializeAssignment(a) {
  return {
    id: a.id, driver_id: a.driver_id, street: a.street, district: a.district || null,
    mahalla: a.mahalla || null, active: !!a.active, created_by: a.created_by ?? null,
    created_by_name: a.created_by_name || null, created_at: a.created_at, updated_at: a.updated_at,
    driver_name: a.driver_name || null, driver_email: a.driver_email || null, driver_phone: a.driver_phone || null,
    truck_status: a.truck_status || 'available',
    truck_status_label: DRIVER_STATUS_LABELS[a.truck_status] || a.truck_status,
    truck_status_note: a.truck_status_note || null, truck_status_at: a.truck_status_at || null,
    open_count: a.open_count != null ? a.open_count : countOpenForAssignment(a),
  };
}

function safeUserFor(reportUserId, viewer, full = false) {
  const u = db.prepare('SELECT id, name, email, phone FROM users WHERE id = ?').get(reportUserId);
  if (!u) return { id: reportUserId, name: 'Noma\'lum' };
  const staff = viewer && ['moderator', 'admin'].includes(viewer.role);
  if (staff || (viewer && viewer.id === u.id)) {
    return full || staff ? { id: u.id, name: u.name, email: u.email, phone: u.phone } : { id: u.id, name: u.name };
  }
  return { id: u.id, name: u.name.split(' ')[0] + (u.name.split(' ')[1] ? ' ' + u.name.split(' ')[1][0] + '.' : '') };
}

function serializeReport(r, viewer = null, { withEvents = false } = {}) {
  const cats = getCategoryMap();
  const cat = cats.get(r.category);
  const out = {
    id: r.id,
    category: r.category,
    category_label: cat?.label || r.category,
    category_color: cat?.color || '#64748b',
    category_emoji: cat?.emoji || '♻️',
    description: r.description,
    photo: r.photo,
    lat: r.lat,
    lng: r.lng,
    district: r.district,
    mahalla: r.mahalla,
    address: r.address,
    street: r.street || extractStreet(r.address),
    status: r.status,
    status_label: STATUS_LABELS[r.status] || r.status,
    moderation_note: r.moderation_note,
    duplicate_of: r.duplicate_of,
    rating: r.rating ?? null,
    rating_comment: r.rating_comment ?? null,
    rated_by: r.rated_by ?? null,
    rated_at: r.rated_at ?? null,
    created_at: r.created_at,
    updated_at: r.updated_at,
    resolved_at: r.resolved_at,
    reporter: safeUserFor(r.user_id, viewer),
    is_mine: !!(viewer && viewer.id === r.user_id),
  };
  if (withEvents) {
    const drv = driversForReport(r)[0];
    out.assigned_driver = drv ? { id: drv.id, name: drv.name, email: drv.email } : null;
    out.events = db.prepare(`
      SELECT e.id, e.type, e.note, e.created_at, e.actor_id, u.name AS actor_name, u.role AS actor_role
      FROM report_events e LEFT JOIN users u ON u.id = e.actor_id
      WHERE e.report_id = ? ORDER BY e.id ASC
    `).all(r.id).map((e) => ({
      id: e.id, type: e.type, note: e.note, created_at: e.created_at,
      actor: e.actor_name ? { id: e.actor_id, name: e.actor_name, role: e.actor_role } : null,
    }));
  }
  return out;
}

function visibleReportsFor(viewer) {
  if (!viewer) return "r.status IN ('approved','in_progress','resolved')";
  if (viewer.role === 'moderator' || viewer.role === 'admin') return '1=1';
  if (viewer.role === 'driver') return "r.status IN ('approved','in_progress')";
  // Oddiy foydalanuvchi xabari avval moderatsiya navbatiga tushadi ('new').
  // Xaritaga faqat moderator tasdiqlagandan keyin chiqadi — egasining o'ziga ham.
  // (Egasi xabarini "Mening xabarlarim" bo'limi va tafsilot orqali kuzatadi.)
  return "r.status IN ('approved','in_progress','resolved')";
}

function reportFilter({ viewer, scope = 'map', status, category, district, q, mine }) {
  const where = [];
  const params = [];
  if (scope === 'mine' || mine) {
    if (viewer) { where.push('r.user_id = ?'); params.push(viewer.id); }
    else where.push('1=0');
  } else if (scope === 'queue') {
    where.push("r.status = 'new'");
  } else if (scope === 'driver') {
    where.push("r.status IN ('approved','in_progress')");
    if (viewer && viewer.role === 'driver') {
      const dw = driverReportWhere(viewer.id);
      where.push(dw.sql);
      params.push(...dw.params);
    }
  } else {
    where.push(visibleReportsFor(viewer));
  }
  if (status && STATUSES.includes(status)) { where.push('r.status = ?'); params.push(status); }
  if (category) { where.push('r.category = ?'); params.push(category); }
  if (district) { where.push('r.district = ?'); params.push(district); }
  if (q) {
    where.push('(r.description LIKE ? OR r.address LIKE ? OR r.mahalla LIKE ? OR r.district LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  return { sql: where.join(' AND '), params };
}

function reportStats(viewer) {
  let vis = visibleReportsFor(viewer);
  let visParams = [];
  if (viewer && viewer.role === 'driver') {
    const dw = driverReportWhere(viewer.id);
    vis = `r.status IN ('approved','in_progress') AND ${dw.sql}`;
    visParams = dw.params;
  }
  const rows = db.prepare(`
    SELECT status, COUNT(*) AS c FROM reports r WHERE ${vis} GROUP BY status
  `).all(...visParams);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of rows) byStatus[r.status] = r.c;
  const total = rows.reduce((s, r) => s + r.c, 0);
  const byCategory = db.prepare(`
    SELECT r.category, COUNT(*) AS c FROM reports r WHERE ${vis} GROUP BY r.category
  `).all(...visParams);
  const byDistrict = db.prepare(`
    SELECT r.district, COUNT(*) AS c FROM reports r WHERE ${vis} AND r.district IS NOT NULL GROUP BY r.district ORDER BY c DESC
  `).all(...visParams);
  const mine = viewer ? db.prepare('SELECT COUNT(*) AS c FROM reports WHERE user_id = ?').get(viewer.id).c : 0;
  const resolvedRate = total ? Math.round((byStatus.resolved / total) * 100) : 0;
  return { total, by_status: byStatus, by_category: byCategory, by_district: byDistrict, mine, resolved_rate: resolvedRate };
}

/* ------------------------------ photo handling ----------------------------- */

const IMG_SIGNATURES = [
  { ext: 'jpg', mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', mime: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: 'webp', mime: 'image/webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { ext: 'gif', mime: 'image/gif', test: (b) => b.toString('ascii', 0, 3) === 'GIF' },
];

function savePhoto(dataUrl) {
  if (!dataUrl) return null;
  const m = String(dataUrl).match(/^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) throw Object.assign(new Error('Rasm formati noto\'g\'ri'), { status: 400 });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) throw Object.assign(new Error('Rasm 6 MB dan katta bo\'lmasligi kerak'), { status: 413 });
  if (buf.length < 100) throw Object.assign(new Error('Rasm fayli bo\'sh'), { status: 400 });
  const sig = IMG_SIGNATURES.find((s) => s.test(buf));
  if (!sig) throw Object.assign(new Error('Faqat JPG, PNG, WEBP yoki GIF rasm yuklash mumkin'), { status: 400 });
  const name = `r_${Date.now()}_${crypto.randomBytes(5).toString('hex')}.${sig.ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}

/* --------------------------------- SSE ------------------------------------ */

const sseClients = new Set();
let sseSeq = 0;

function sseSend(res, event, data) {
  try {
    res.write(`id: ${++sseSeq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch { /* ignore */ }
}

function broadcast(event, data, filter = () => true) {
  for (const client of sseClients) {
    if (client.user && filter(client.user)) sseSend(client.res, event, data);
  }
}

function broadcastReportNew(report, user) {
  broadcast('report:new', { report, at: now() }, (u) => ['moderator', 'admin'].includes(u.role));
  if (report.status === 'approved' || report.status === 'in_progress') {
    const driverIds = driversForReport(report).map((d) => d.id);
    broadcast('report:new', { report, at: now() }, (u) => u.role === 'driver' && driverIds.includes(u.id));
  }
  if (user) broadcast('notification', { title: 'Yangi xabar', body: `#${report.id} — ${report.category_label}` }, (u) => u.id === user.id);
}

function broadcastReportUpdate(report) {
  const driverIds = driversForReport(report).map((d) => d.id);
  broadcast('report:update', { report, at: now() }, (u) =>
    ['moderator', 'admin'].includes(u.role) || u.id === report.reporter?.id ||
    (u.role === 'driver' && driverIds.includes(u.id) && ['approved', 'in_progress'].includes(report.status))
  );
}

/* ------------------------------- rate limits ------------------------------- */

const loginAttempts = new Map();
const reportRate = new Map();

function rateLimit(map, key, max, windowMs) {
  const t = Date.now();
  const arr = (map.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) return false;
  arr.push(t);
  map.set(key, arr);
  return true;
}

/* --------------------------------- routes --------------------------------- */

async function handleApi(req, res, url) {
  const method = req.method;
  const p = url.pathname;
  const ctx = auth(req, url);

  /* ---- auth ---- */
  if (p === '/api/auth/me' && method === 'GET') {
    return ok(res, { user: publicUser(ctx.user) });
  }

  if (p === '/api/auth/login' && method === 'POST') {
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const ip = req.socket.remoteAddress || 'x';
    if (!rateLimit(loginAttempts, `${ip}:${email}`, 10, 10 * 60e3)) {
      return fail(res, 429, 'Juda ko\'p urinish. 10 daqiqadan so\'ng qayta harakat qiling');
    }
    const u = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);
    if (!u || !verifyPassword(password, u.password_hash)) return fail(res, 401, 'Email yoki parol noto\'g\'ri');
    if (u.blocked) return fail(res, 403, 'Hisobingiz bloklangan. Administratorga murojaat qiling');
    const token = createSession(u.id);
    const isSecure = req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
    return json(res, 200, { ok: true, user: publicUser(u), token }, { 'Set-Cookie': cookieHeader(token, SESSION_MAX_AGE, isSecure) });
  }

  if (p === '/api/auth/register' && method === 'POST') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const phone = String(body.phone || '').trim() || null;
    const district = DISTRICTS.includes(body.district) ? body.district : null;
    const mahalla = String(body.mahalla || '').trim() || null;
    if (name.length < 2) return fail(res, 400, 'Ism kamida 2 belgidan iborat bo\'lishi kerak');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Email manzil noto\'g\'ri');
    if (password.length < 6) return fail(res, 400, 'Parol kamida 6 belgidan iborat bo\'lishi kerak');
    if (phone && !/^[+\d\s()-]{7,20}$/.test(phone)) return fail(res, 400, 'Telefon raqami noto\'g\'ri');
    if (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email)) {
      return fail(res, 409, 'Bu email bilan foydalanuvchi allaqachon mavjud');
    }
    const r = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, district, mahalla, created_at)
      VALUES (?, ?, ?, ?, 'user', ?, ?, ?)
    `).run(name, email, phone, hashPassword(password), district, mahalla, now());
    const token = createSession(Number(r.lastInsertRowid));
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
    const isSecure = req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
    return json(res, 201, { ok: true, user: publicUser(u), token }, { 'Set-Cookie': cookieHeader(token, SESSION_MAX_AGE, isSecure) });
  }

  if (p === '/api/auth/logout' && method === 'POST') {
    destroySession(ctx.token);
    const isSecure = req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0, isSecure) });
  }

  /* ---- meta ---- */
  if (p === '/api/meta' && method === 'GET') {
    return ok(res, {
      categories: getCategories(),
      districts: DISTRICTS,
      statuses: STATUSES.map((s) => ({ key: s, label: STATUS_LABELS[s] })),
      driver_statuses: DRIVER_STATUSES.map((s) => ({ key: s, label: DRIVER_STATUS_LABELS[s] })),
      stats: reportStats(ctx.user),
    });
  }

  /* ---- stats ---- */
  if (p === '/api/stats' && method === 'GET') {
    return ok(res, { stats: reportStats(ctx.user) });
  }

  /* ---- events (SSE) ---- */
  if (p === '/api/events' && method === 'GET') {
    if (!ctx.user) return fail(res, 401, 'Avval tizimga kiring');
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    const client = { res, user: ctx.user };
    sseClients.add(client);
    sseSend(res, 'ready', { user: publicUser(ctx.user) });
    const hb = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* ignore */ } }, 25000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(client); });
    return;
  }

  /* ---- reports ---- */
  if (p === '/api/reports' && method === 'GET') {
    const scope = url.searchParams.get('scope') || 'map';
    if (scope === 'queue' && !['moderator', 'admin'].includes(ctx.user?.role)) {
      return fail(res, 403, 'Bu bo\'lim faqat moderator va administrator uchun');
    }
    const { sql, params } = reportFilter({
      viewer: ctx.user, scope,
      status: url.searchParams.get('status'),
      category: url.searchParams.get('category'),
      district: url.searchParams.get('district'),
      q: url.searchParams.get('q'),
      mine: url.searchParams.get('mine') === '1',
    });
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 100)));
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
    const total = db.prepare(`SELECT COUNT(*) AS c FROM reports r WHERE ${sql}`).get(...params).c;
    const rows = db.prepare(`SELECT r.* FROM reports r WHERE ${sql} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    return ok(res, {
      reports: rows.map((r) => serializeReport(r, ctx.user)),
      total, limit, offset,
    });
  }

  if (p === '/api/reports' && method === 'POST') {
    if (!requireAuth(ctx, res)) return;
    if (ctx.user.role === 'driver') {
      return fail(res, 403, 'Haydovchi faqat xaritani ko\'ra oladi va xabar yubora olmaydi');
    }
    if (!rateLimit(reportRate, String(ctx.user.id), 12, 3600e3)) {
      return fail(res, 429, 'Soatiga 12 tadan ko\'p xabar yuborish mumkin emas');
    }
    const body = await readBody(req);
    const category = String(body.category || '');
    const description = String(body.description || '').trim();
    const district = String(body.district || '').trim() || null;
    const mahalla = String(body.mahalla || '').trim() || null;
    const address = String(body.address || '').trim() || null;
    const lat = Number(body.lat);
    const lng = Number(body.lng);

    if (!getCategoryMap().has(category)) return fail(res, 400, 'Kategoriyani tanlang');
    if (description.length < 10) return fail(res, 400, 'Tavsif kamida 10 belgidan iborat bo\'lishi kerak');
    if (description.length > 2000) return fail(res, 400, 'Tavsif 2000 belgidan oshmasligi kerak');
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return fail(res, 400, 'Joylashuvni xaritada belgilang');
    }
    if (!body.photo) return fail(res, 400, 'Muammo rasmini yuklang');
    if (district && !DISTRICTS.includes(district)) return fail(res, 400, 'Hudud nomi noto\'g\'ri');

    let photo;
    try { photo = savePhoto(body.photo); }
    catch (e) { return fail(res, e.status || 400, e.message); }

    const ts = now();
    const street = extractStreet(address);
    const ins = db.prepare(`
      INSERT INTO reports (user_id, category, description, photo, lat, lng, district, mahalla, address, street, street_norm, address_norm,
        status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)
    `).run(ctx.user.id, category, description, photo, lat, lng, district, mahalla, address,
      street, street ? normalizeStreet(street) : null, address ? normalizeStreet(address) : null,
      ts, ts);
    const id = Number(ins.lastInsertRowid);
    logEvent(id, ctx.user.id, 'created', 'Xabar yuborildi');
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
    const report = serializeReport(row, ctx.user, { withEvents: true });
    broadcastReportNew(report, ctx.user);
    return json(res, 201, { ok: true, report });
  }

  const reportMatch = p.match(/^\/api\/reports\/(\d+)$/);
  if (reportMatch && method === 'GET') {
    const id = Number(reportMatch[1]);
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
    if (!row) return fail(res, 404, 'Xabar topilmadi');
    const isOwner = ctx.user && ctx.user.id === row.user_id;
    const isStaff = ctx.user && ['moderator', 'admin'].includes(ctx.user.role);
    const isDriver = ctx.user && ctx.user.role === 'driver';
    const publicVisible = ['approved', 'in_progress', 'resolved'].includes(row.status);
    const driverVisible = isDriver && ['approved', 'in_progress'].includes(row.status)
      && driversForReport(row).some((d) => d.id === ctx.user.id);
    if (isDriver) {
      if (!driverVisible) return fail(res, 404, 'Xabar topilmadi');
    } else if (!isOwner && !isStaff && !publicVisible) {
      return fail(res, 404, 'Xabar topilmadi');
    }
    return ok(res, { report: serializeReport(row, ctx.user, { withEvents: true }) });
  }

  const moderateMatch = p.match(/^\/api\/reports\/(\d+)\/moderate$/);
  if (moderateMatch && method === 'POST') {
    if (!requireRole(ctx, res, ['moderator', 'admin'])) return;
    const id = Number(moderateMatch[1]);
    const body = await readBody(req);
    const action = String(body.action || '');
    const note = String(body.note || '').trim();
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
    if (!row) return fail(res, 404, 'Xabar topilmadi');

    const allowed = ['approve', 'reject', 'duplicate', 'in_progress', 'resolved', 'reopen'];
    if (!allowed.includes(action)) return fail(res, 400, 'Amal noto\'g\'ri');

    let newStatus = row.status;
    let duplicateOf = null;
    let title = '';
    let eventType = action;

    if (action === 'approve') {
      if (row.status === 'rejected') return fail(res, 400, 'Rad etilgan xabarni avval qayta oching');
      newStatus = 'approved';
      title = 'Xabaringiz tasdiqlandi';
      logEvent(id, ctx.user.id, 'approved', note || 'Moderator tomonidan tasdiqlandi');
    } else if (action === 'reject') {
      if (note.length < 3) return fail(res, 400, 'Rad etish sababini yozing (kamida 3 belgi)');
      newStatus = 'rejected';
      title = 'Xabaringiz rad etildi';
      logEvent(id, ctx.user.id, 'rejected', note);
    } else if (action === 'duplicate') {
      duplicateOf = Number(body.duplicate_of);
      if (!Number.isInteger(duplicateOf) || duplicateOf === id) return fail(res, 400, 'Takroriy xabar ID sini ko\'rsating');
      const orig = db.prepare('SELECT id FROM reports WHERE id = ?').get(duplicateOf);
      if (!orig) return fail(res, 400, 'Takroriy deb belgilanadigan xabar topilmadi');
      newStatus = 'rejected';
      title = 'Xabaringiz takroriy deb belgilandi';
      logEvent(id, ctx.user.id, 'duplicate', note || `#${duplicateOf} xabar bilan takrorlanadi`);
    } else if (action === 'in_progress') {
      if (!['approved', 'in_progress'].includes(row.status)) return fail(res, 400, 'Faqat tasdiqlangan xabarni boshlash mumkin');
      newStatus = 'in_progress';
      title = 'Muammo bartaraf etilmoqda';
      logEvent(id, ctx.user.id, 'in_progress', note || 'Ish boshlandi');
    } else if (action === 'resolved') {
      if (!['approved', 'in_progress'].includes(row.status)) return fail(res, 400, 'Faqat tasdiqlangan xabarni hal qilindi deb belgilash mumkin');
      newStatus = 'resolved';
      title = 'Muammo hal qilindi';
      logEvent(id, ctx.user.id, 'resolved', note || 'Muammo bartaraf etildi');
    } else if (action === 'reopen') {
      if (row.status !== 'rejected') return fail(res, 400, 'Faqat rad etilgan xabarni qayta ochish mumkin');
      newStatus = 'new';
      duplicateOf = null;
      title = 'Xabaringiz qayta ko\'rib chiqilmoqda';
      logEvent(id, ctx.user.id, 'reopened', note || 'Qayta ko\'rib chiqishga qaytarildi');
    }

    const ts = now();
    db.prepare(`
      UPDATE reports SET status = ?, moderation_note = ?, duplicate_of = ?, updated_at = ?,
        resolved_at = CASE WHEN ? = 'resolved' THEN ? ELSE resolved_at END
      WHERE id = ?
    `).run(newStatus, note || row.moderation_note, duplicateOf, ts, newStatus, ts, id);

    const notifyBody = note || (action === 'resolved'
      ? `#${id} muammo hal qilindi. Bajartilgan ishni 5 ballik tizimda baholang.`
      : `#${id} xabar holati: ${STATUS_LABELS[newStatus]}`);
    notify(row.user_id, id, title, notifyBody);
    const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
    const report = serializeReport(updated, ctx.user, { withEvents: true });

    if (action === 'approve') {
      const driverIds = driversForReport(updated).map((d) => d.id);
      broadcast('report:new', { report, at: ts }, (u) => u.role === 'driver' && driverIds.includes(u.id));
    }
    broadcastReportUpdate(report);
    broadcast('notification', { title, body: `#${id} — ${STATUS_LABELS[newStatus]}`, report_id: id }, (u) => u.id === row.user_id);
    return ok(res, { report });
  }

  /* ---- rating: bajarilgan ishni 1–5 ballik tizimda baholash ---- */
  const rateMatch = p.match(/^\/api\/reports\/(\d+)\/rate$/);
  if (rateMatch && method === 'POST') {
    if (!requireAuth(ctx, res)) return;
    const id = Number(rateMatch[1]);
    const body = await readBody(req);
    const rating = Number(body.rating);
    const comment = String(body.comment || '').trim().slice(0, 500) || null;
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
    if (!row) return fail(res, 404, 'Xabar topilmadi');
    if (ctx.user.id !== row.user_id) {
      return fail(res, 403, 'Faqat xabar muallifi bajarilgan ishni baholay oladi');
    }
    if (row.status !== 'resolved') {
      return fail(res, 400, 'Faqat hal qilingan (bajarilgan) ishni baholash mumkin');
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return fail(res, 400, 'Baho 1 dan 5 gacha bo\'lishi kerak');
    }
    if (row.rating != null) {
      return fail(res, 409, 'Bu ish allaqachon baholangan');
    }
    const ts = now();
    db.prepare(`
      UPDATE reports
      SET rating = ?, rating_comment = ?, rated_by = ?, rated_at = ?, updated_at = ?
      WHERE id = ?
    `).run(rating, comment, ctx.user.id, ts, ts, id);
    logEvent(id, ctx.user.id, 'rated', comment ? `${rating}/5 — ${comment}` : `${rating}/5 baho berildi`);
    const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
    const report = serializeReport(updated, ctx.user, { withEvents: true });
    broadcastReportUpdate(report);
    return ok(res, { report });
  }

  /* ---- notifications ---- */
  if (p === '/api/notifications' && method === 'GET') {
    if (!requireAuth(ctx, res)) return;
    const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(ctx.user.id);
    const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0').get(ctx.user.id).c;
    return ok(res, { notifications: rows.map((n) => ({ ...n, read: !!n.read })), unread });
  }

  if (p === '/api/notifications/read' && method === 'POST') {
    if (!requireAuth(ctx, res)) return;
    const body = await readBody(req);
    if (Array.isArray(body.ids) && body.ids.length) {
      const stmt = db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?');
      for (const id of body.ids) stmt.run(Number(id), ctx.user.id);
    } else {
      db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(ctx.user.id);
    }
    return ok(res);
  }

  /* ---- street assignments & driver status ---- */
  if (p === '/api/assignments' && method === 'GET') {
    if (!requireRole(ctx, res, ['moderator', 'admin'])) return;
    const assignments = db.prepare(`
      SELECT a.*, u.name AS driver_name, u.email AS driver_email, u.phone AS driver_phone,
        u.truck_status, u.truck_status_note, u.truck_status_at, u.blocked AS driver_blocked,
        (SELECT COUNT(*) FROM reports r
          WHERE r.status IN ('approved','in_progress')
            AND (r.street_norm = a.street_norm OR (r.address_norm IS NOT NULL AND r.address_norm LIKE '%' || a.street_norm || '%'))
            AND (a.district IS NULL OR a.district = '' OR r.district IS NULL OR a.district = r.district)) AS open_count,
        cb.name AS created_by_name
      FROM street_assignments a
      JOIN users u ON u.id = a.driver_id
      LEFT JOIN users cb ON cb.id = a.created_by
      ORDER BY u.name, a.district_norm, a.street
    `).all().map(serializeAssignment);
    const driversRaw = db.prepare("SELECT id, name, email, phone, truck_status, truck_status_note, truck_status_at, blocked FROM users WHERE role = 'driver' ORDER BY name").all();
    const drivers = driversRaw.map((d) => ({
      ...d,
      blocked: !!d.blocked,
      truck_status: d.truck_status || 'available',
      truck_status_label: DRIVER_STATUS_LABELS[d.truck_status] || d.truck_status,
      truck_status_note: d.truck_status_note || null,
      truck_status_at: d.truck_status_at || null,
      assignments_count: assignments.filter((a) => a.driver_id === d.id).length,
    }));
    return ok(res, { assignments, drivers });
  }

  if (p === '/api/streets' && method === 'GET') {
    if (!requireRole(ctx, res, ['moderator', 'admin'])) return;
    const rows = db.prepare(`
      SELECT MIN(street) AS street, street_norm, district, MIN(mahalla) AS mahalla,
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('approved','in_progress') THEN 1 ELSE 0 END) AS open_count
      FROM reports
      WHERE street IS NOT NULL AND street <> ''
      GROUP BY street_norm, district
      ORDER BY open_count DESC, street
    `).all();
    const assigns = db.prepare('SELECT a.*, u.name AS driver_name FROM street_assignments a JOIN users u ON u.id = a.driver_id WHERE a.active = 1').all();
    const streets = rows.map((r) => {
      const found = assigns.find((a) => reportMatchesAssignment(r, a));
      return {
        street: r.street, street_norm: r.street_norm, district: r.district || null,
        mahalla: r.mahalla || null, total: r.total, open_count: r.open_count || 0,
        assigned_driver_id: found ? found.driver_id : null,
        assigned_driver_name: found ? found.driver_name : null,
      };
    });
    return ok(res, { streets });
  }

  if (p === '/api/assignments' && method === 'POST') {
    if (!requireRole(ctx, res, ['moderator', 'admin'])) return;
    const body = await readBody(req);
    const driverId = Number(body.driver_id);
    const street = String(body.street || '').trim();
    const district = String(body.district || '').trim() || null;
    const mahalla = String(body.mahalla || '').trim().slice(0, 80) || null;
    if (!Number.isInteger(driverId) || driverId < 1) return fail(res, 400, 'Haydovchini tanlang');
    if (street.length < 2) return fail(res, 400, "Ko'cha nomini kiriting (kamida 2 belgi)");
    if (street.length > 120) return fail(res, 400, "Ko'cha nomi juda uzun");
    if (district && !DISTRICTS.includes(district)) return fail(res, 400, "Hudud nomi noto'g'ri");
    const driver = db.prepare('SELECT * FROM users WHERE id = ?').get(driverId);
    if (!driver || driver.role !== 'driver') return fail(res, 400, "Faqat haydovchi hisobiga ko'cha biriktirish mumkin");
    if (driver.blocked) return fail(res, 400, 'Haydovchi bloklangan. Avval blokdan chiqaring');
    const streetNorm = normalizeStreet(street);
    const districtNorm = district ? normalizeStreet(district) : '';
    const existing = db.prepare(`
      SELECT a.*, u.name AS driver_name FROM street_assignments a JOIN users u ON u.id = a.driver_id
      WHERE a.active = 1 AND a.street_norm = ? AND a.district_norm = ?
    `).get(streetNorm, districtNorm);
    if (existing) {
      return fail(res, 409, `"${street}" ko'chasi allaqachon ${existing.driver_name}ga biriktirilgan. Avval o'sha biriktiruvni o'chiring`, { assignment_id: existing.id, driver_id: existing.driver_id });
    }
    const ts = now();
    let ins;
    try {
      ins = db.prepare(`
        INSERT INTO street_assignments (driver_id, street, street_norm, district, district_norm, mahalla, active, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `).run(driverId, street, streetNorm, district, districtNorm, mahalla, ctx.user.id, ts, ts);
    } catch {
      return fail(res, 409, "Bu ko'cha allaqachon boshqa haydovchiga biriktirilgan");
    }
    const row = db.prepare(`
      SELECT a.*, u.name AS driver_name, u.email AS driver_email, u.phone AS driver_phone,
        u.truck_status, u.truck_status_note, u.truck_status_at, cb.name AS created_by_name
      FROM street_assignments a JOIN users u ON u.id = a.driver_id LEFT JOIN users cb ON cb.id = a.created_by
      WHERE a.id = ?
    `).get(Number(ins.lastInsertRowid));
    const assignment = serializeAssignment({ ...row, open_count: countOpenForAssignment(row) });
    notify(driverId, null, "Yangi ko'cha biriktirildi", `Sizga "${street}" ko'chasi biriktirildi. Endi faqat shu ko'chadagi vazifalar sizga chiqadi.`);
    broadcast('assignment:changed', { action: 'created', assignment, at: ts }, (u) => ['moderator', 'admin'].includes(u.role) || u.id === driverId);
    return json(res, 201, { ok: true, assignment });
  }

  const assignMatch = p.match(/^\/api\/assignments\/(\d+)$/);
  if (assignMatch && method === 'DELETE') {
    if (!requireRole(ctx, res, ['moderator', 'admin'])) return;
    const id = Number(assignMatch[1]);
    const row = db.prepare('SELECT a.*, u.name AS driver_name FROM street_assignments a JOIN users u ON u.id = a.driver_id WHERE a.id = ?').get(id);
    if (!row) return fail(res, 404, 'Biriktiruv topilmadi');
    db.prepare('DELETE FROM street_assignments WHERE id = ?').run(id);
    notify(row.driver_id, null, "Ko'cha biriktiruvi bekor qilindi", `"${row.street}" ko'chasi sizdan olindi.`);
    broadcast('assignment:changed', { action: 'deleted', assignment: { id, driver_id: row.driver_id, street: row.street, district: row.district }, at: now() }, (u) => ['moderator', 'admin'].includes(u.role) || u.id === row.driver_id);
    return ok(res, { deleted: id });
  }

  if (p === '/api/driver/me' && method === 'GET') {
    if (!requireAuth(ctx, res)) return;
    if (ctx.user.role !== 'driver') return fail(res, 403, "Bu bo'lim faqat haydovchilar uchun");
    const assignments = getDriverAssignments(ctx.user.id).map((a) => serializeAssignment(a));
    return ok(res, {
      assignments,
      truck_status: ctx.user.truck_status || 'available',
      truck_status_label: DRIVER_STATUS_LABELS[ctx.user.truck_status] || ctx.user.truck_status || 'available',
      truck_status_note: ctx.user.truck_status_note || null,
      truck_status_at: ctx.user.truck_status_at || null,
      driver_statuses: DRIVER_STATUSES.map((s) => ({ key: s, label: DRIVER_STATUS_LABELS[s] })),
    });
  }

  if (p === '/api/driver/status' && method === 'PATCH') {
    if (!requireAuth(ctx, res)) return;
    if (ctx.user.role !== 'driver') return fail(res, 403, "Faqat haydovchi o'z holatini o'zgartira oladi");
    const body = await readBody(req);
    const status = String(body.status || '').trim();
    const note = String(body.note || '').trim().slice(0, 300) || null;
    if (!DRIVER_STATUSES.includes(status)) return fail(res, 400, "Holat noto'g'ri. Quyidagilardan birini tanlang: " + DRIVER_STATUSES.join(', '));
    const ts = now();
    db.prepare('UPDATE users SET truck_status = ?, truck_status_note = ?, truck_status_at = ? WHERE id = ?').run(status, note, ts, ctx.user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
    const payload = {
      driver_id: ctx.user.id, name: updated.name, status,
      status_label: DRIVER_STATUS_LABELS[status], note, at: ts,
    };
    broadcast('driver:status', payload, (u) => ['moderator', 'admin'].includes(u.role) || u.id === ctx.user.id);
    const staff = db.prepare("SELECT id FROM users WHERE role IN ('moderator','admin') AND blocked = 0").all();
    for (const s of staff) {
      notify(s.id, null, 'Haydovchi holati yangilandi', `${updated.name}: ${payload.status_label}${note ? ' — ' + note : ''}`);
    }
    return ok(res, { user: publicUser(updated), driver_status: payload });
  }

  if (p === '/api/drivers' && method === 'POST') {
    if (!requireRole(ctx, res, ['moderator', 'admin'])) return;
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const phone = String(body.phone || '').trim() || null;
    const districtRaw = String(body.district || '').trim() || null;
    const mahalla = String(body.mahalla || '').trim().slice(0, 80) || null;
    if (name.length < 2) return fail(res, 400, "Ism kamida 2 belgi bo'lishi kerak");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, "Email noto'g'ri");
    if (password.length < 6) return fail(res, 400, "Parol kamida 6 belgi bo'lishi kerak");
    if (phone && !/^[+\d\s()-]{7,20}$/.test(phone)) return fail(res, 400, "Telefon raqami noto'g'ri");
    if (districtRaw && !DISTRICTS.includes(districtRaw)) return fail(res, 400, "Hudud nomi noto'g'ri");
    if (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email)) return fail(res, 409, 'Bu email allaqachon mavjud');
    const r = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, district, mahalla, created_at)
      VALUES (?, ?, ?, ?, 'driver', ?, ?, ?)
    `).run(name, email, phone, hashPassword(password), districtRaw, mahalla, now());
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
    return json(res, 201, { ok: true, user: publicUser(u) });
  }

  /* ---- admin ---- */
  if (p === '/api/admin/overview' && method === 'GET') {
    if (!requireRole(ctx, res, ['admin'])) return;
    const stats = reportStats(ctx.user);
    const users = db.prepare("SELECT role, COUNT(*) AS c FROM users GROUP BY role").all();
    const byRole = Object.fromEntries(users.map((u) => [u.role, u.c]));
    const resolved = db.prepare(`
      SELECT AVG((julianday(resolved_at) - julianday(created_at)) * 24) AS hours
      FROM reports WHERE status = 'resolved' AND resolved_at IS NOT NULL
    `).get().hours;
    const ratingRow = db.prepare('SELECT AVG(rating) AS avg, COUNT(rating) AS c FROM reports WHERE rating IS NOT NULL').get();
    const week = db.prepare("SELECT COUNT(*) AS c FROM reports WHERE created_at >= ?")
      .get(new Date(Date.now() - 7 * 864e5).toISOString()).c;
    const resolvedWeek = db.prepare("SELECT COUNT(*) AS c FROM reports WHERE status = 'resolved' AND resolved_at >= ?")
      .get(new Date(Date.now() - 7 * 864e5).toISOString()).c;
    return ok(res, {
      stats, by_role: byRole, avg_resolution_hours: resolved ? Math.round(resolved * 10) / 10 : null,
      week_total: week, week_resolved: resolvedWeek,
      avg_rating: ratingRow.avg != null ? Math.round(ratingRow.avg * 10) / 10 : null,
      rated_count: ratingRow.c,
      total_users: users.reduce((s, u) => s + u.c, 0),
    });
  }

  if (p === '/api/admin/users' && method === 'GET') {
    if (!requireRole(ctx, res, ['admin'])) return;
    const rows = db.prepare(`
      SELECT u.id, u.name, u.email, u.phone, u.role, u.district, u.mahalla, u.blocked, u.truck_status, u.truck_status_note, u.truck_status_at, u.created_at,
        (SELECT COUNT(*) FROM reports r WHERE r.user_id = u.id) AS reports_count
      FROM users u ORDER BY u.created_at DESC
    `).all();
    return ok(res, { users: rows.map((u) => ({ ...u, blocked: !!u.blocked })) });
  }

  if (p === '/api/admin/users' && method === 'POST') {
    if (!requireRole(ctx, res, ['moderator', 'admin'])) return;
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const role = String(body.role || 'moderator');
    const district = DISTRICTS.includes(body.district) ? body.district : null;
    if (name.length < 2) return fail(res, 400, 'Ism kamida 2 belgi bo\'lishi kerak');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Email noto\'g\'ri');
    if (password.length < 6) return fail(res, 400, 'Parol kamida 6 belgi bo\'lishi kerak');
    if (!['user', 'moderator', 'driver', 'admin'].includes(role)) return fail(res, 400, 'Rol noto\'g\'ri');
    if (ctx.user.role === 'moderator' && role !== 'driver') return fail(res, 403, "Moderator faqat haydovchi qo'sha oladi");
    if (body.district && !DISTRICTS.includes(body.district)) return fail(res, 400, "Hudud nomi noto'g'ri");
    const phoneRaw = String(body.phone || '').trim();
    if (phoneRaw && !/^[+\d\s()-]{7,20}$/.test(phoneRaw)) return fail(res, 400, "Telefon raqami noto'g'ri");
    if (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email)) return fail(res, 409, 'Bu email allaqachon mavjud');
    const r = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, district, mahalla, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(name, email, String(body.phone || '').trim() || null, hashPassword(password), role, district,
      String(body.mahalla || '').trim() || null, now());
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
    return json(res, 201, { ok: true, user: publicUser(u) });
  }

  const userMatch = p.match(/^\/api\/admin\/users\/(\d+)$/);
  if (userMatch && method === 'PATCH') {
    if (!requireRole(ctx, res, ['admin'])) return;
    const id = Number(userMatch[1]);
    if (id === ctx.user.id) return fail(res, 400, 'O\'z hisobingizni o\'zgartira olmaysiz');
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) return fail(res, 404, 'Foydalanuvchi topilmadi');
    const body = await readBody(req);
    if (typeof body.blocked === 'boolean') {
      db.prepare('UPDATE users SET blocked = ? WHERE id = ?').run(body.blocked ? 1 : 0, id);
      if (body.blocked) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      notify(id, null, body.blocked ? 'Hisob bloklandi' : 'Hisob blokdan chiqarildi',
        body.blocked ? 'Administrator hisobingizni blokladi' : 'Hisobingiz qayta faollashtirildi');
    }
    if (body.role && ['user', 'moderator', 'driver', 'admin'].includes(body.role)) {
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(body.role, id);
    }
    if (body.password) {
      if (String(body.password).length < 6) return fail(res, 400, 'Parol kamida 6 belgi bo\'lishi kerak');
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(body.password), id);
    }
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return ok(res, { user: { ...publicUser(u), blocked: !!u.blocked } });
  }

  if (p === '/api/admin/categories' && method === 'POST') {
    if (!requireRole(ctx, res, ['admin'])) return;
    const body = await readBody(req);
    const label = String(body.label || '').trim();
    if (label.length < 2) return fail(res, 400, 'Kategoriya nomini kiriting');
    let key = String(body.key || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!key) key = 'cat_' + crypto.randomBytes(3).toString('hex');
    if (db.prepare('SELECT key FROM categories WHERE key = ?').get(key)) return fail(res, 409, 'Bunday kategoriya mavjud');
    const color = /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#14b8a6';
    const emoji = String(body.emoji || '♻️').slice(0, 4);
    db.prepare('INSERT INTO categories (key, label, color, emoji, sort) VALUES (?, ?, ?, ?, ?)')
      .run(key, label, color, emoji, 99);
    return json(res, 201, { ok: true, categories: getCategories() });
  }

  const catMatch = p.match(/^\/api\/admin\/categories\/([a-z0-9_]+)$/);
  if (catMatch && method === 'PATCH') {
    if (!requireRole(ctx, res, ['admin'])) return;
    const key = catMatch[1];
    const cat = db.prepare('SELECT * FROM categories WHERE key = ?').get(key);
    if (!cat) return fail(res, 404, 'Kategoriya topilmadi');
    const body = await readBody(req);
    db.prepare('UPDATE categories SET label = ?, color = ?, emoji = ?, active = ? WHERE key = ?').run(
      String(body.label || cat.label).slice(0, 60),
      /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : cat.color,
      String(body.emoji || cat.emoji).slice(0, 4),
      body.active === undefined ? cat.active : (body.active ? 1 : 0),
      key,
    );
    return ok(res, { categories: getCategories() });
  }

  if (p === '/api/admin/export.csv' && method === 'GET') {
    if (!requireRole(ctx, res, ['admin', 'moderator'])) return;
    const rows = db.prepare(`
      SELECT r.*, u.name AS user_name, u.email AS user_email
      FROM reports r JOIN users u ON u.id = r.user_id ORDER BY r.id DESC
    `).all();
    const cats = getCategoryMap();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['ID', 'Sana', 'Kategoriya', 'Holat', 'Hudud', 'Mahalla', 'Manzil', 'Lat', 'Lng', 'Fuqaro', 'Email', 'Tavsif', 'Izoh', 'Baho (1-5)', 'Baho izohi'].map(esc).join(','),
      ...rows.map((r) => [
        r.id, r.created_at, cats.get(r.category)?.label || r.category, STATUS_LABELS[r.status] || r.status,
        r.district, r.mahalla, r.address, r.lat, r.lng, r.user_name, r.user_email, r.description,
        r.moderation_note, r.rating ?? '', r.rating_comment ?? '',
      ].map(esc).join(',')),
    ];
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ecovision-reports-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
    return res.end('\uFEFF' + lines.join('\r\n'));
  }

  return fail(res, 404, 'API manzil topilmadi');
}

/* ------------------------------- static files ------------------------------ */

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  if (rel.startsWith('/uploads/')) {
    const name = path.basename(rel);
    const file = path.join(UPLOAD_DIR, name);
    if (!fs.existsSync(file)) return fail(res, 404, 'Fayl topilmadi');
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'public, max-age=86400' });
    return fs.createReadStream(file).pipe(res);
  }
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return fail(res, 403, 'Ruxsat yo\'q');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA fallback
    const index = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(index)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(index).pipe(res);
    }
    return fail(res, 404, 'Sahifa topilmadi');
  }
  const ext = path.extname(file).toLowerCase();
  const live = ['.html', '.js', '.css'].includes(ext);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': live ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(file).pipe(res);
}

/* --------------------------------- server ---------------------------------- */

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (err) {
    console.error('[error]', err);
    if (!res.headersSent) fail(res, err.status || 500, err.status ? err.message : 'Server xatosi');
    else res.end();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  EcoVision ishga tushdi:  http://localhost:${PORT}\n`);
  console.log('  Demo hisoblar:');
  console.log('   admin     admin@ecovision.uz / admin123');
  console.log('   moderator moderator@ecovision.uz / mod123');
  console.log('   driver    driver@ecovision.uz / driver123');
  console.log('   driver2   driver2@ecovision.uz / driver123');
  console.log('   user      aziza@ecovision.uz / user123');
  console.log('   user      sardor@ecovision.uz / user123');
  console.log('   user      malika@ecovision.uz / user123');
  console.log('   user      rustam@ecovision.uz / user123\n');
});
