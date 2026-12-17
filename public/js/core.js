/* EcoVision — umumiy yordamchi funksiyalar */

export const state = {
  user: null,
  meta: { categories: [], districts: [], statuses: [] },
  stats: null,
  reports: [],
  notifications: [],
  unread: 0,
  filters: { category: '', status: '', district: '', q: '' },
  map: null,
  mapMarkers: new Map(),
  view: null,
  sse: null,
  lastReport: null,
};

export const STATUS = {
  new: { label: 'Yangi', color: '#2563eb', bg: '#eff6ff', dot: '#3b82f6', icon: 'spark' },
  approved: { label: 'Tasdiqlangan', color: '#15803d', bg: '#f0fdf4', dot: '#22c55e', icon: 'checkCircle' },
  in_progress: { label: 'Bartaraf etilmoqda', color: '#b45309', bg: '#fffbeb', dot: '#f59e0b', icon: 'clock' },
  resolved: { label: 'Hal qilindi', color: '#0f766e', bg: '#f0fdfa', dot: '#14b8a6', icon: 'check' },
  rejected: { label: 'Rad etilgan', color: '#b91c1c', bg: '#fef2f2', dot: '#ef4444', icon: 'xCircle' },
};

export const ROLE_LABELS = {
  user: 'Aholi',
  moderator: 'Moderator',
  driver: 'Haydovchi',
  admin: 'Administrator',
};

export function getStoredToken() {
  try { return localStorage.getItem('eco_token') || ''; } catch { return ''; }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem('eco_token', token);
    else localStorage.removeItem('eco_token');
  } catch { /* ignore */ }
}

export async function api(path, options = {}) {
  const opts = { credentials: 'same-origin', ...options };
  const headers = { ...(opts.headers || {}) };
  const token = getStoredToken();
  if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
  if (opts.body && typeof opts.body !== 'string') {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  opts.headers = headers;
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new Error('Server bilan aloqa yo\'q. Internet aloqasini tekshiring.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) {
    if (res.status === 401) {
      setStoredToken('');
      if (state.user) {
        state.user = null;
        window.dispatchEvent(new CustomEvent('eco:unauthorized'));
      }
    }
    throw new Error(data?.error || `Xatolik (${res.status})`);
  }
  if (path === '/api/auth/logout') setStoredToken('');
  else if (data?.token) setStoredToken(data.token);
  return data;
}

export const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const catMeta = (key) => state.meta.categories.find((c) => c.key === key)
  || { key, label: key, color: '#64748b', emoji: '♻️' };

const MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const MONTHS_LONG = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const pad2 = (n) => String(n).padStart(2, '0');

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function fmtDay(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function fmtLongDate(d = new Date()) {
  return `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}, ${WEEKDAYS[d.getDay()]}`;
}

export function timeAgo(iso) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'hozir';
  if (min < 60) return `${min} daqiqa oldin`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} soat oldin`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} kun oldin`;
  return fmtDay(iso);
}

export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
}

export function avatarColor(seed = 1) {
  const palette = ['#15803d', '#0e7490', '#b45309', '#7c3aed', '#be123c', '#0f766e', '#4d7c0f'];
  return palette[Math.abs(Number(seed) || seed.length) % palette.length];
}

export function debounce(fn, wait = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

/* --------------------------------- icons ---------------------------------- */

const ICONS = {
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  map: '<path d="M14.1 6 9 3 2 6v15l7-3 5 3 7-3V3l-7 3Z"/><path d="M9 3v15"/><path d="M14.1 6v15"/>',
  mapPin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  truck: '<path d="M14 18V6a1 1 0 0 0-1-1H2v12a1 1 0 0 0 1 1h1"/><path d="M14 9h4l4 4v4a1 1 0 0 1-1 1h-1"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/><path d="M9 18h6"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  spark: '<path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3Z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7Z"/>',
  wind: '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/>',
  tree: '<path d="M12 22v-7"/><path d="M9 9h.01"/><path d="m12 2 5 7h-3l4 6H6l4-6H7l5-7Z"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  recycle: '<path d="M7 19H4.8a2 2 0 0 1-1.7-3l2.7-4.5"/><path d="m9 22 3-5 3 5"/><path d="M12 17 9 12h6l-3 5Z"/><path d="M17 19h2.2a2 2 0 0 0 1.7-3l-2.7-4.5"/><path d="M14.5 4.5 12 2 9.5 4.5"/><path d="M12 2v7"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  send: '<path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
  arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  xCircle: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  flag: '<path d="M4 22V4c0-1 1-2 2-2h10l-2 5 2 5H6"/><path d="M4 4h2"/>',
  fire: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.4-4.5 1.5-6 .5 2.5 2 3.5 3.5 5 1 1 1.5 2.2 1.5 3.5a5 5 0 1 1-10 0c0-1.2.4-2.3 1-3.2.3 1.3 1 2.5 2 3.2Z"/>',
  star: '<path d="m12 2.8 2.8 6 6.6.8-4.85 4.5 1.25 6.5L12 17.4l-5.8 3.2 1.25-6.5L2.6 9.6l6.6-.8z"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  minimize: '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  navigation: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  chevronUp: '<path d="m18 15-6-6-6 6"/>',
};

export function icon(name, size = 18, cls = '') {
  const path = ICONS[name] || ICONS.info;
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

/* --------------------------------- toasts --------------------------------- */

function toastRoot() {
  let root = document.querySelector('.toast-root');
  if (!root) {
    root = document.createElement('div');
    root.className = 'toast-root';
    document.body.appendChild(root);
  }
  return root;
}

export function toast(message, type = 'success', title = '') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const icons = { success: 'checkCircle', error: 'xCircle', info: 'info', warning: 'alert' };
  el.innerHTML = `
    <span class="toast-ico">${icon(icons[type] || 'info', 19)}</span>
    <div class="toast-copy">${title ? `<strong>${esc(title)}</strong>` : ''}<span>${esc(message)}</span></div>
    <button class="toast-x" aria-label="Yopish">${icon('close', 15)}</button>`;
  toastRoot().appendChild(el);
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  el.querySelector('.toast-x').addEventListener('click', close);
  setTimeout(close, type === 'error' ? 6500 : 4200);
}

/* --------------------------------- modal ---------------------------------- */

let escHandler = null;

export function openModal({ title, subtitle = '', body, size = 'md', footer = '', onMount, closeOnBackdrop = true }) {
  const root = document.createElement('div');
  root.className = 'modal-backdrop';
  root.innerHTML = `
    <div class="modal-card modal-${size}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <button class="icon-btn modal-close" aria-label="Yopish">${icon('close', 20)}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(root);
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => root.classList.add('show'));

  const close = () => {
    root.classList.remove('show');
    if (escHandler) { document.removeEventListener('keydown', escHandler); escHandler = null; }
    setTimeout(() => {
      root.remove();
      if (!document.querySelector('.modal-backdrop.show, .drawer-backdrop.show')) document.body.classList.remove('no-scroll');
    }, 220);
  };
  root.querySelector('.modal-close').addEventListener('click', close);
  if (closeOnBackdrop) {
    root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
  }
  escHandler = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', escHandler);
  onMount?.(root, close);
  return { root, close };
}

export function confirmAction({ title, message, confirmText = 'Tasdiqlash', danger = false }) {
  return new Promise((resolve) => {
    const { root, close } = openModal({
      title,
      size: 'sm',
      body: `<p class="confirm-text">${esc(message)}</p>`,
      footer: `<button class="btn btn-ghost" data-no>Bekor qilish</button>
               <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(confirmText)}</button>`,
    });
    root.querySelector('[data-no]').addEventListener('click', () => { close(); resolve(false); });
    root.querySelector('[data-yes]').addEventListener('click', () => { close(); resolve(true); });
  });
}

/* ------------------------------ notifications ----------------------------- */

export function renderNotifications(panel, list) {
  if (!list.length) {
    panel.innerHTML = `<div class="empty small">${icon('bell', 26)}<p>Hozircha bildirishnomalar yo'q</p></div>`;
    return;
  }
  panel.innerHTML = list.map((n) => `
    <button class="notif-item ${n.read ? '' : 'unread'}" data-report="${n.report_id || ''}">
      <span class="notif-dot"></span>
      <span class="notif-copy">
        <strong>${esc(n.title)}</strong>
        <span>${esc(n.body || '')}</span>
        <em>${timeAgo(n.created_at)}</em>
      </span>
    </button>`).join('');
}

/* --------------------------------- badges --------------------------------- */

export function statusBadge(status, extra = '') {
  const s = STATUS[status] || STATUS.new;
  return `<span class="badge status-badge ${extra}" style="--sc:${s.color};--sb:${s.bg}">
    <i style="background:${s.dot}"></i>${esc(s.label)}</span>`;
}

export function ratingBadge(report) {
  if (!report || report.rating == null) return '';
  const title = report.rating_comment ? `Izoh: ${report.rating_comment}` : 'Bajarilgan ish bahosi';
  return `<span class="badge rating-badge" title="${esc(title)}">${icon('star', 13)} ${report.rating}/5</span>`;
}

export function statusTracker(status) {
  const steps = [
    { key: 'new', label: 'Yuborildi' },
    { key: 'approved', label: 'Tasdiqlandi' },
    { key: 'in_progress', label: 'Jarayonda' },
    { key: 'resolved', label: 'Hal qilindi' },
  ];
  if (status === 'rejected') {
    return `<div class="tracker rejected">
      <div class="tracker-reject">${icon('xCircle', 20)} <div><strong>Xabar rad etilgan</strong><span>Sababini quyida ko'rishingiz mumkin</span></div></div>
    </div>`;
  }
  const order = steps.findIndex((s) => s.key === status);
  return `<div class="tracker">${steps.map((s, i) => `
    <div class="tracker-step ${i <= order ? 'done' : ''} ${i === order ? 'current' : ''}">
      <span class="tracker-dot">${i <= order ? icon('check', 12) : i + 1}</span>
      <span>${s.label}</span>
    </div>`).join('<span class="tracker-line"></span>')}</div>`;
}

/* ------------------------------- file helpers ------------------------------ */

export function fileToDataUrl(file, maxSize = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Faqat rasm faylini yuklang'));
    if (file.size > 12 * 1024 * 1024) return reject(new Error('Rasm hajmi 12 MB dan oshmasligi kerak'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Faylni o\'qishda xatolik'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Rasm fayli buzuq'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function debounceInput(el, fn, wait = 350) {
  const d = debounce(fn, wait);
  el.addEventListener('input', () => d(el.value.trim()));
}
