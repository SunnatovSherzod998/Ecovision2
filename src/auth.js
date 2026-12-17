import crypto from 'node:crypto';
import { db, now } from './db.js';

const SESSION_DAYS = 14;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [salt, hash] = String(stored).split(':');
    const calc = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return calc.length === expected.length && crypto.timingSafeEqual(calc, expected);
  } catch {
    return false;
  }
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const created = new Date();
  const expires = new Date(created.getTime() + SESSION_DAYS * 864e5);
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, created.toISOString(), expires.toISOString());
  return token;
}

export function destroySession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function getToken(req, url) {
  const cookies = parseCookies(req);
  if (cookies.eco_sid) return cookies.eco_sid;
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return url?.searchParams?.get('token') || null;
}

export function getUserByToken(token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.name, u.email, u.phone, u.role, u.district, u.mahalla, u.blocked, u.truck_status, u.truck_status_note, u.truck_status_at, u.created_at, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    destroySession(token);
    return null;
  }
  return {
    id: row.id, name: row.name, email: row.email, phone: row.phone, role: row.role,
    district: row.district, mahalla: row.mahalla, blocked: !!row.blocked, created_at: row.created_at,
    truck_status: row.truck_status || 'available', truck_status_note: row.truck_status_note || null,
    truck_status_at: row.truck_status_at || null,
  };
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone || null, role: u.role,
    district: u.district || null, mahalla: u.mahalla || null, blocked: !!u.blocked, created_at: u.created_at,
    truck_status: u.truck_status || null, truck_status_note: u.truck_status_note || null,
    truck_status_at: u.truck_status_at || null,
  };
}

export function cookieHeader(token, maxAgeSec, isSecure = false) {
  const parts = [`eco_sid=${token}`, 'Path=/', 'HttpOnly', isSecure ? 'SameSite=None' : 'SameSite=Lax'];
  if (isSecure) parts.push('Secure');
  if (maxAgeSec === 0) parts.push('Max-Age=0');
  else parts.push(`Max-Age=${maxAgeSec}`);
  return parts.join('; ');
}

export const SESSION_MAX_AGE = SESSION_DAYS * 86400;
