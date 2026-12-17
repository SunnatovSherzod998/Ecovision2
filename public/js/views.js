/* EcoVision — sahifalar (auth, rol panellari) */
import {
  state, api, esc, catMeta, STATUS, ROLE_LABELS, icon, fmtDate, fmtLongDate, timeAgo,
  statusBadge, ratingBadge, statusTracker, openModal, toast, confirmAction,
  initials, avatarColor, debounce, renderNotifications,
} from './core.js';
import { openReportDrawer, openReportForm, reportMiniCard } from './reports.js';
import {
  initMap, renderMarkers, focusReport, destroyMap, UZBEKISTAN_CENTER, regionCenter, flyToRegion, routeLink,
  drawRoute, clearRoute, openReportPopup, formatDistance, formatDuration, navArrowSvg,
  getUserLocation, peekUserLocation, drawUserLocationMarker, setupMapFullscreen,
} from './map.js';

/* ------------------------------- tiny helpers ------------------------------ */

const loading = (text = 'Yuklanmoqda…') => `<div class="page-loading"><span class="spinner"></span><p>${esc(text)}</p></div>`;

const errorBlock = (msg) => `<div class="page-error">${icon('alert', 34)}<h3>Xatolik yuz berdi</h3><p>${esc(msg)}</p>
  <button class="btn btn-primary" onclick="location.reload()">${icon('refresh', 16)} Qayta yuklash</button></div>`;

const truncate = (s, n = 110) => (s.length > n ? s.slice(0, n).trimEnd() + '…' : s);

function statCard(label, value, ico, tone = 'green', sub = '') {
  return `<div class="stat-card tone-${tone}">
    <span class="stat-ico">${icon(ico, 21)}</span>
    <div class="stat-copy">
      <span class="stat-label">${esc(label)}</span>
      <strong class="stat-value">${esc(value)}</strong>
      ${sub ? `<small>${esc(sub)}</small>` : ''}
    </div>
  </div>`;
}

function setPage(title, sub) {
  const t = document.querySelector('[data-page-title]');
  const s = document.querySelector('[data-page-sub]');
  if (t) t.textContent = title;
  if (s) s.textContent = sub || '';
}

const NAV = {
  user: [
    { view: 'map', href: '#/map', label: 'Ekologik xarita', icon: 'map' },
    { view: 'mine', href: '#/mine', label: 'Mening xabarlarim', icon: 'list' },
  ],
  moderator: [
    { view: 'queue', href: '#/queue', label: 'Moderatsiya navbati', icon: 'shield' },
    { view: 'assignments', href: '#/assignments', label: "Ko'chalar va haydovchilar", icon: 'truck' },
    { view: 'reports', href: '#/reports', label: 'Barcha xabarlar', icon: 'list' },
    { view: 'map', href: '#/map', label: 'Xarita', icon: 'map' },
  ],
  driver: [
    { view: 'driver', href: '#/driver', label: 'Vazifalar xaritasi', icon: 'truck' },
  ],
  admin: [
    { view: 'dashboard', href: '#/dashboard', label: 'Boshqaruv paneli', icon: 'chart' },
    { view: 'users', href: '#/users', label: 'Foydalanuvchilar', icon: 'users' },
    { view: 'categories', href: '#/categories', label: 'Kategoriyalar', icon: 'settings' },
    { view: 'assignments', href: '#/assignments', label: "Ko'chalar va haydovchilar", icon: 'truck' },
    { view: 'queue', href: '#/queue', label: 'Moderatsiya', icon: 'shield' },
    { view: 'map', href: '#/map', label: 'Xarita', icon: 'map' },
  ],
};

export const PAGE_META = {
  map: ['Ekologik xarita', 'Shahar va mahallalardagi ekologik muammolar xaritada'],
  mine: ['Mening xabarlarim', 'Yuborgan xabarlaringiz holatini kuzatib boring'],
  queue: ['Moderatsiya navbati', 'Yangi xabarlarni tekshiring, tasdiqlang yoki rad eting'],
  reports: ['Barcha xabarlar', 'Fuqarolardan kelgan barcha xabarlar ro\'yxati'],
  driver: ['Vazifalar xaritasi', "Biriktirilgan ko'chadagi vazifalar — real vaqtda"],
  assignments: ["Ko'chalar va haydovchilar", "Har bir ko'chaga bitta haydovchi biriktirish va mashina holatlari"],
  dashboard: ['Boshqaruv paneli', 'Platforma bo\'yicha umumiy statistika va tahlil'],
  users: ['Foydalanuvchilar', 'Foydalanuvchilarni boshqarish va rollarni tayinlash'],
  categories: ['Kategoriyalar', 'Muammo turlarini sozlash'],
};

export function navForRole(role) { return NAV[role] || NAV.user; }

/* ---------------------------------- AUTH ---------------------------------- */

const ROLE_CARDS = [
  { label: 'Aholi', icon: 'users', desc: 'Xabar yuboradi va kuzatadi' },
  { label: 'Moderator', icon: 'shield', desc: 'Tekshiradi va moderatsiya qiladi' },
  { label: 'Haydovchi', icon: 'truck', desc: "Faqat biriktirilgan ko'chasi bo'ylab harakatlanadi" },
  { label: 'Administrator', icon: 'chart', desc: 'Statistika va foydalanuvchilar' },
];

const DRIVER_STATUS = {
  available: { label: "Tayyor (bo'sh)", icon: 'checkCircle' },
  working: { label: 'Ishda', icon: 'truck' },
  full: { label: "Mashina to'ldi", icon: 'trash' },
  emptying: { label: "Bo'shatishga ketmoqda", icon: 'route' },
  off_duty: { label: 'Navbatchi emas', icon: 'clock' },
};

function driverStatusBadge(status, note = '') {
  const s = DRIVER_STATUS[status] || DRIVER_STATUS.available;
  return `<span class="badge ts-badge ts-${esc(status || 'available')}" title="${esc(note || '')}">${icon(s.icon, 13)} ${esc(s.label)}</span>`;
}

function normStreetClient(s) {
  return String(s || '').toLowerCase().replace(/['’‘`´ʻʼ]/g, '').replace(/\s+/g, ' ').trim();
}

export function renderAuth() {
  const st = state.stats || { total: 0, by_status: { resolved: 0 } };
  const districts = state.meta.districts?.length || 14;
  const app = document.getElementById('app');
  app.innerHTML = `
  <div class="auth-page">
    <section class="auth-brand">
      <div class="brand-logo">
        <span class="logo-mark">${icon('leaf', 24)}</span>
        <span class="logo-text">Eco<em>Vision</em></span>
      </div>
      <div class="brand-copy">
        <h1>Shahringizni <span>birgalikda</span> toza saqlaymiz.</h1>
        <p>Mahalla, shahar va viloyatlar miqyosidagi ekologik muammolarni xaritada qayd eting, ularning hal etilishini real vaqtda kuzatib boring.</p>
        <div class="brand-stats">
          <div><strong>${st.total}</strong><span>Xaritadagi xabarlar</span></div>
          <div><strong>${st.by_status?.resolved || 0}</strong><span>Hal qilingan muammolar</span></div>
          <div><strong>${districts}</strong><span>Hududlar</span></div>
        </div>
      </div>
      <div class="brand-roles">
        ${ROLE_CARDS.map((d) => `<div class="role-card">
          <span class="role-ico">${icon(d.icon, 18)}</span>
          <div><strong>${esc(d.label)}</strong><span>${esc(d.desc)}</span></div>
        </div>`).join('')}
      </div>
      <div class="brand-foot">© 2026 EcoVision · O'zbekiston bo'ylab raqamli ekologik xizmat</div>
      <div class="brand-glow g1"></div>
      <div class="brand-glow g2"></div>
      <div class="brand-grid"></div>
    </section>

    <section class="auth-panel">
      <div class="auth-card">
        <div class="auth-head">
          <span class="mobile-logo"><span class="logo-mark">${icon('leaf', 20)}</span> Eco<em>Vision</em></span>
          <h2 data-auth-title>Xush kelibsiz!</h2>
          <p data-auth-sub>Hisobingizga kirib, platformadan foydalanishni boshlang.</p>
        </div>
        <div class="auth-tabs">
          <button class="active" data-tab="login" type="button">Kirish</button>
          <button data-tab="register" type="button">Ro'yxatdan o'tish</button>
        </div>

        <form id="loginForm" class="auth-form" novalidate>
          <label class="field"><span class="field-label">Email</span>
            <div class="input-ico">${icon('mail', 16)}<input class="input" type="email" name="email" placeholder="email@misol.uz" autocomplete="email" required></div>
          </label>
          <label class="field"><span class="field-label">Parol</span>
            <div class="input-ico">${icon('lock', 16)}<input class="input" type="password" name="password" placeholder="••••••••" autocomplete="current-password" required></div>
          </label>
          <div class="form-error" data-error hidden></div>
          <button class="btn btn-primary btn-block btn-lg" type="submit">${icon('arrowRight', 18)} Kirish</button>
        </form>

        <form id="registerForm" class="auth-form" hidden novalidate>
          <div class="form-row two">
            <label class="field"><span class="field-label">To'liq ism</span><input class="input" name="name" placeholder="Ism Familiya" required></label>
            <label class="field"><span class="field-label">Telefon</span><input class="input" name="phone" placeholder="+998 90 123 45 67"></label>
          </div>
          <label class="field"><span class="field-label">Email</span>
            <div class="input-ico">${icon('mail', 16)}<input class="input" type="email" name="email" placeholder="email@misol.uz" required></div>
          </label>
          <div class="form-row two">
            <label class="field"><span class="field-label">Hudud</span>
              <select class="input" name="district"><option value="">Tanlang</option>${(state.meta.districts || []).map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select>
            </label>
            <label class="field"><span class="field-label">Mahalla</span><input class="input" name="mahalla" placeholder="Mahalla nomi"></label>
          </div>
          <label class="field"><span class="field-label">Parol</span>
            <div class="input-ico">${icon('lock', 16)}<input class="input" type="password" name="password" placeholder="Kamida 6 belgi" required></div>
          </label>
          <div class="form-error" data-error hidden></div>
          <button class="btn btn-primary btn-block btn-lg" type="submit">${icon('users', 18)} Ro'yxatdan o'tish</button>
        </form>

      </div>
      <p class="auth-note">${icon('shield', 14)} Ma'lumotlaringiz himoyalangan. Xabarlar moderatsiyadan o'tadi.</p>
    </section>
  </div>`;

  const tabs = app.querySelectorAll('[data-tab]');
  const loginForm = app.querySelector('#loginForm');
  const registerForm = app.querySelector('#registerForm');
  const tabSwitch = (tab) => {
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    loginForm.hidden = tab !== 'login';
    registerForm.hidden = tab !== 'register';
    app.querySelector('[data-auth-title]').textContent = tab === 'login' ? 'Xush kelibsiz!' : 'Hisob yarating';
    app.querySelector('[data-auth-sub]').textContent = tab === 'login'
      ? 'Hisobingizga kirib, platformadan foydalanishni boshlang.'
      : 'Aholi sifatida ro\'yxatdan o\'ting va xabar yuborishni boshlang.';
  };
  tabs.forEach((t) => t.addEventListener('click', () => tabSwitch(t.dataset.tab)));

  const showError = (form, msg) => {
    const box = form.querySelector('[data-error]');
    box.textContent = msg;
    box.hidden = !msg;
  };

  const busy = (btn, on, text) => {
    btn.disabled = on;
    if (on) { btn.dataset.html = btn.innerHTML; btn.innerHTML = `<span class="spinner light"></span> ${text}`; }
    else if (btn.dataset.html) btn.innerHTML = btn.dataset.html;
  };

  async function doLogin(email, password, btn, form) {
    showError(form, '');
    busy(btn, true, 'Kirilmoqda…');
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: { email, password } });
      state.user = data.user;
      window.dispatchEvent(new CustomEvent('eco:login'));
    } catch (err) {
      showError(form, err.message);
      busy(btn, false);
    }
  }

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = loginForm.email.value.trim();
    const password = loginForm.password.value;
    if (!email || !password) return showError(loginForm, 'Email va parolni kiriting');
    doLogin(email, password, loginForm.querySelector('button[type=submit]'), loginForm);
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(registerForm);
    const btn = registerForm.querySelector('button[type=submit]');
    showError(registerForm, '');
    busy(btn, true, 'Yaratilmoqda…');
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: {
          name: fd.get('name'), email: fd.get('email'), phone: fd.get('phone'),
          district: fd.get('district'), mahalla: fd.get('mahalla'), password: fd.get('password'),
        },
      });
      state.user = data.user;
      window.dispatchEvent(new CustomEvent('eco:login'));
    } catch (err) {
      showError(registerForm, err.message);
      busy(btn, false);
    }
  });

}

/* ---------------------------------- SHELL --------------------------------- */

export function renderShell() {
  const user = state.user;
  const nav = navForRole(user.role);
  const showBottomNav = user.role !== 'driver';
  const bottomNavItems = showBottomNav ? nav.slice(0, user.role === 'admin' ? 3 : 4) : [];
  const app = document.getElementById('app');
  app.innerHTML = `
  <div class="app-shell ${showBottomNav ? 'has-bottom-nav' : ''}">
    <div class="sidebar-overlay"></div>
    <aside class="sidebar">
      <a class="logo" href="#/${nav[0].view}">
        <span class="logo-mark">${icon('leaf', 22)}</span>
        <span class="logo-text">Eco<em>Vision</em></span>
      </a>
      <div class="side-role">${icon('shield', 13)} ${esc(ROLE_LABELS[user.role])} paneli</div>
      <nav class="side-nav">
        ${nav.map((n) => `<a class="nav-item" href="${n.href}" data-nav="${n.view}">${icon(n.icon, 19)}<span>${esc(n.label)}</span></a>`).join('')}
      </nav>
      ${user.role === 'user' ? `<button class="side-cta" data-side-new>${icon('plus', 18)} Yangi xabar yuborish</button>` : ''}
      ${user.role === 'driver' ? `<div class="side-driver-note">${icon('info', 15)}<p>Siz faqat o'zingizga biriktirilgan ko'chadagi vazifalarni ko'rasiz. Mashina holatini (masalan, «mashina to'ldi») vazifalar sahifasidan belgilang.</p></div>` : ''}
      <div class="sidebar-foot">
        <div class="user-card">
          <span class="avatar" style="background:${avatarColor(user.id)}">${initials(user.name)}</span>
          <div class="uc-copy"><strong>${esc(user.name)}</strong><span>${esc(ROLE_LABELS[user.role])}${user.district ? ' · ' + esc(user.district) : ''}</span></div>
        </div>
        <button class="logout-btn" data-logout title="Chiqish">${icon('logout', 18)}</button>
      </div>
    </aside>

    <div class="app-main">
      <header class="topbar">
        <button class="icon-btn menu-btn" data-menu aria-label="Menyu">${icon('menu', 21)}</button>
        <div class="topbar-title">
          <h1 data-page-title></h1>
          <p data-page-sub></p>
        </div>
        <div class="topbar-actions">
          ${user.role === 'user' ? `<button class="btn btn-primary btn-sm top-new" data-top-new>${icon('plus', 16)} <span>Yangi xabar</span></button>` : ''}
          <button class="icon-btn" data-refresh title="Yangilash">${icon('refresh', 18)}</button>
          <button class="notif-btn" data-notif title="Bildirishnomalar">${icon('bell', 19)}<span class="notif-badge" data-badge hidden>0</span></button>
          <div class="topbar-user" title="${esc(user.name)}"><span class="avatar sm" style="background:${avatarColor(user.id)}">${initials(user.name)}</span></div>
        </div>
        <div class="notif-panel" data-notif-panel hidden>
          <div class="notif-head"><strong>Bildirishnomalar</strong><button class="link-btn" data-read-all>Barchasini o'qilgan qilish</button></div>
          <div class="notif-list" data-notif-list></div>
        </div>
      </header>
      <main id="view" class="view"></main>
    </div>

    ${showBottomNav ? `<nav class="mobile-bottom-nav" aria-label="Mobil menyu">
      ${bottomNavItems.map((n) => `<a class="mbn-item" href="${n.href}" data-nav="${n.view}">${icon(n.icon, 20)}<span>${esc(n.label.split(' ')[0])}</span></a>`).join('')}
      ${user.role === 'user' ? `<button class="mbn-item mbn-cta" type="button" data-side-new>${icon('plus', 20)}<span>Xabar</span></button>` : ''}
      <button class="mbn-item" type="button" data-menu-bottom>${icon('menu', 20)}<span>Menyu</span></button>
    </nav>` : ''}
  </div>`;

  const shell = app.querySelector('.app-shell');
  const overlay = shell.querySelector('.sidebar-overlay');
  const closeNav = () => shell.classList.remove('nav-open');
  shell.querySelector('[data-menu]').addEventListener('click', () => shell.classList.toggle('nav-open'));
  shell.querySelector('[data-menu-bottom]')?.addEventListener('click', () => shell.classList.toggle('nav-open'));
  overlay.addEventListener('click', closeNav);
  shell.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', closeNav));

  shell.querySelector('[data-logout]').addEventListener('click', async () => {
    const yes = await confirmAction({ title: 'Tizimdan chiqish', message: 'Hisobingizdan chiqmoqchimisiz?', confirmText: 'Chiqish', danger: true });
    if (!yes) return;
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('eco:logout'));
  });

  shell.querySelector('[data-refresh]').addEventListener('click', () => window.dispatchEvent(new CustomEvent('eco:refresh')));

  shell.querySelectorAll('[data-top-new], [data-side-new]').forEach((b) => b.addEventListener('click', () => {
    openReportForm({ onCreated: () => window.dispatchEvent(new CustomEvent('eco:refresh')) });
  }));

  const panel = shell.querySelector('[data-notif-panel]');
  const bell = shell.querySelector('[data-notif]');
  bell.addEventListener('click', async (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    if (!panel.hidden) await refreshNotifications();
  });
  panel.addEventListener('click', async (e) => {
    e.stopPropagation();
    const item = e.target.closest('[data-report]');
    if (item) {
      const rid = Number(item.dataset.report);
      panel.hidden = true;
      if (rid) openReportDrawer(rid, { onChanged: () => window.dispatchEvent(new CustomEvent('eco:refresh')) });
    }
  });
  document.addEventListener('click', () => { if (panel) panel.hidden = true; });
  shell.querySelector('[data-read-all]').addEventListener('click', async () => {
    try { await api('/api/notifications/read', { method: 'POST', body: {} }); await refreshNotifications(); } catch (err) { toast(err.message, 'error'); }
  });
}

export function setActiveNav(view) {
  document.querySelectorAll('.nav-item, .mbn-item[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === view));
}

export async function refreshNotifications() {
  if (!state.user) return;
  try {
    const data = await api('/api/notifications');
    state.notifications = data.notifications;
    state.unread = data.unread;
    const badge = document.querySelector('[data-badge]');
    if (badge) { badge.hidden = data.unread === 0; badge.textContent = data.unread > 9 ? '9+' : String(data.unread); }
    const list = document.querySelector('[data-notif-list]');
    if (list) renderNotifications(list, data.notifications);
  } catch { /* ignore */ }
}

/* --------------------------------- MAP VIEW -------------------------------- */

function statusFilterChips(staff) {
  const keys = staff ? ['new', 'approved', 'in_progress', 'resolved', 'rejected'] : ['approved', 'in_progress', 'resolved'];
  return `<button class="chip active" data-status="">Barchasi</button>` +
    keys.map((k) => `<button class="chip" data-status="${k}"><i style="background:${STATUS[k].dot}"></i>${STATUS[k].label}</button>`).join('');
}

export async function renderMapView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Xarita yuklanmoqda…');
  const user = state.user;
  const staff = ['moderator', 'admin'].includes(user.role);
  let meta, data;
  try {
    [meta, data] = await Promise.all([api('/api/meta'), api('/api/reports?scope=map&limit=200')]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.meta = meta;
  state.stats = meta.stats;
  let all = data.reports;
  const filters = { q: '', category: '', district: '', status: '' };
  let selectedId = null;
  let selectedReport = null;
  let routeSeq = 0;
  let rnavUnsub = null;

  const mapQuery = () => `/api/reports?scope=map&limit=200${filters.district ? `&district=${encodeURIComponent(filters.district)}` : ''}`;
  async function reloadReports() {
    try {
      const d = await api(mapQuery());
      all = d.reports;
    } catch { /* ignore */ }
  }

  const st = meta.stats;
  view.innerHTML = `
    <div class="page map-page">
      <div class="stats-grid four">
        ${statCard('Jami xabarlar', st.total, 'mapPin', 'green', `${st.by_status.new ? st.by_status.new + ' ta yangi' : 'Xaritada ko\'rinadi'}`)}
        ${statCard('Tasdiqlangan', st.by_status.approved, 'checkCircle', 'blue', 'Moderator tasdiqlagan')}
        ${statCard('Bartaraf etilmoqda', st.by_status.in_progress, 'truck', 'amber', 'Ish olib borilmoqda')}
        ${statCard('Hal qilindi', st.by_status.resolved, 'check', 'teal', `${st.resolved_rate}% barcha xabarlardan`)}
      </div>
      <div class="map-layout">
        <aside class="map-side">
          <div class="map-side-head">
            <div><strong>Xabarlar ro'yxati</strong><span class="muted small" data-count></span></div>
            <select class="input input-sm" data-category>
              <option value="">Barcha turlar</option>
              ${meta.categories.filter((c) => c.active !== 0 || all.some((r) => r.category === c.key)).map((c) => `<option value="${esc(c.key)}">${c.emoji} ${esc(c.label)}</option>`).join('')}
            </select>
          </div>
          <select class="input input-sm map-region-select" data-district title="Hudud bo'yicha ko'rsatish">
            <option value="">Barcha hududlar</option>
            ${(meta.districts || []).map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
          </select>
          <div class="filter-chips" data-statuses>${statusFilterChips(staff)}</div>
          <div class="map-list" data-list></div>
        </aside>
        <div class="map-stage">
          <div class="map-canvas" id="mainMap"></div>
          <div class="map-legend">
            <span><i style="background:#22c55e"></i>Tasdiqlangan</span>
            <span><i style="background:#f59e0b"></i>Jarayonda</span>
            <span><i style="background:#14b8a6"></i>Hal qilindi</span>
            ${staff ? '<span><i style="background:#3b82f6"></i>Yangi</span><span><i style="background:#ef4444"></i>Rad etilgan</span>' : ''}
          </div>
          ${user.role === 'user' ? `<button class="map-fab" data-new>${icon('plus', 18)} Yangi xabar</button>` : ''}
          <div class="route-panel" data-route-panel hidden></div>
          <button class="map-fs-btn" data-map-fs type="button" title="To'liq ekran">${icon('maximize', 15)}<span data-fs-text>To'liq ekran</span></button>
          <button class="map-loc-btn" data-locate title="Joylashuvimdan marshrut chiziladi">${icon('mapPin', 15)}<span data-loc-text>Mening joylashuvim</span></button>
        </div>
      </div>
    </div>`;

  const q = (s) => view.querySelector(s);
  const mapEl = q('#mainMap');
  let map;
  try {
    map = initMap(mapEl, { center: UZBEKISTAN_CENTER, zoom: 6 });
    state.map = map;
  } catch (err) { console.warn(err); }

  const fs = setupMapFullscreen(q('.map-stage'), () => map);
  q('[data-map-fs]')?.addEventListener('click', () => fs.toggle());

  // Saytga kirganda olingan joylashuv: marker + tugma holati; keyinroq kelsa marshrut qayta chiziladi
  const knownLoc = peekUserLocation();
  if (knownLoc && map) { drawUserLocationMarker(map, knownLoc); syncLocBtn(knownLoc); }
  window.__eco = window.__eco || {};
  window.__eco.onUserLocation = (loc) => {
    drawUserLocationMarker(map, loc);
    syncLocBtn(loc);
    if (selectedReport) showRouteFor(selectedReport);
  };
  q('[data-locate]')?.addEventListener('click', async () => {
    const btn = q('[data-locate]');
    btn.disabled = true;
    const loc = await getUserLocation({ force: true, timeout: 30000 });
    btn.disabled = false;
    if (loc) {
      state.userLoc = loc;
      drawUserLocationMarker(map, loc);
      syncLocBtn(loc);
      toast('Joylashuvingiz aniqlandi', 'success');
      if (selectedReport) showRouteFor(selectedReport);
    } else {
      toast('Joylashuvni aniqlab bo‘lmadi — brauzer sozlamalaridan ruxsat bering', 'warning');
    }
  });

  const openDrawer = (id) => openReportDrawer(id, {
    onChanged: async () => {
      try {
        const [m, d] = await Promise.all([api('/api/meta'), api(mapQuery())]);
        state.meta = m; state.stats = m.stats; all = d.reports;
        apply();
      } catch { /* ignore */ }
    },
  });
  function syncLocBtn(loc) {
    const btn = q('[data-locate]');
    const txt = q('[data-loc-text]');
    if (!btn) return;
    btn.classList.toggle('active', !!loc);
    if (txt) txt.textContent = loc ? 'Joylashuv aniqlandi' : 'Mening joylashuvim';
  }

  function clearRoutePanel() {
    routeSeq++;
    selectedId = null;
    selectedReport = null;
    if (rnavUnsub) { try { rnavUnsub(); } catch { /* ignore */ } rnavUnsub = null; }
    clearRoute(map);
    const p = q('[data-route-panel]');
    if (p) { p.hidden = true; p.innerHTML = ''; }
    q('[data-list]')?.querySelectorAll('.map-list-item.active').forEach((el) => el.classList.remove('active'));
  }

  async function showRouteFor(report) {
    if (!map || !report) return;
    const panel = q('[data-route-panel]');
    if (!panel) return;
    const cat = catMeta(report.category);
    const seq = ++routeSeq;
    selectedId = report.id;
    selectedReport = report;
    if (rnavUnsub) { try { rnavUnsub(); } catch { /* ignore */ } rnavUnsub = null; }
    q('[data-list]')?.querySelectorAll('.map-list-item').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.id) === report.id);
    });
    panel.hidden = false;
    panel.innerHTML = `
      <div class="route-head">${icon('route', 17)}<strong>Marshrut</strong>
        <button class="icon-btn route-fs" data-route-fs type="button" aria-label="To'liq ekran" title="To'liq ekran">${icon('maximize', 16)}</button>
        <button class="icon-btn route-close" data-route-close aria-label="Yopish">${icon('close', 16)}</button></div>
      <p class="route-loading"><span class="spinner"></span> Yo‘nalish chizilmoqda…</p>`;
    panel.querySelector('[data-route-close]')?.addEventListener('click', clearRoutePanel);
    panel.querySelectorAll('[data-route-fs]').forEach((b) => b.addEventListener('click', () => fs.toggle()));
    fs.sync();
    const info = await drawRoute(map, report);
    if (seq !== routeSeq) return;
    if (!info) {
      panel.innerHTML = `<p class="route-loading">Marshrutni chizib bo‘lmadi</p>`;
      return;
    }
    const ctrl = info.controller;
    const fromText = info.fromSource === 'geo' ? 'Joylashuvingizdan' : 'Xarita markazidan';
    panel.innerHTML = `
      <div class="route-head">${icon('route', 17)}<strong>${cat.emoji} ${esc(cat.label)} <span class="muted">#${report.id}</span></strong>
        <button class="icon-btn route-fs" data-route-fs type="button" aria-label="To'liq ekran" title="To'liq ekran">${icon('maximize', 16)}</button>
        <button class="icon-btn route-close" data-route-close aria-label="Yopish">${icon('close', 16)}</button></div>
      <p class="route-addr">${icon('mapPin', 14)}<span>${esc(report.address || report.mahalla || report.district || 'Manzil ko‘rsatilmagan')}</span></p>
      <div class="route-meta">
        <span>${icon('route', 14)} <em data-rnav-remain-dist>${formatDistance(info.distance)}</em></span>
        <span>${icon('clock', 14)} <em data-rnav-remain-dur>~${formatDuration(info.duration)}</em></span>
        <span>${esc(fromText)}</span>
      </div>
      ${ctrl ? `
      <div class="route-nav-box" data-rnav-box>
        <div class="route-nav-top">
          <span class="route-nav-arrow" data-rnav-arrow>${navArrowSvg('straight')}</span>
          <div class="route-nav-copy">
            <strong data-rnav-dist>${formatDistance(info.distance)}</strong>
            <span data-rnav-instr>Harakat boshlanmoqda…</span>
          </div>
        </div>
        <div class="nav-progress"><i data-rnav-bar style="width:0%"></i></div>
        <div class="route-nav-controls">
          <button class="btn btn-sm btn-primary" data-rnav-play type="button">${icon('pause', 13)}<span>To'xtatish</span></button>
          <button class="btn btn-sm btn-ghost" data-rnav-follow type="button" title="Mashinani kuzatib borish">${icon('navigation', 13)}<span>Kuzatish</span></button>
          <button class="btn btn-sm btn-ghost" data-rnav-speed type="button" title="Tezlik">1x</button>
          <button class="btn btn-sm btn-ghost" data-rnav-restart type="button" title="Qaytadan boshlash">${icon('refresh', 13)}</button>
        </div>
      </div>` : ''}
      ${info.mode === 'straight' ? '<p class="hint">Yo‘l ma’lumoti yuklanmagani uchun taxminiy to‘g‘ri chiziq ko‘rsatildi.</p>' : ''}
      <div class="route-actions">
        <button class="btn btn-sm btn-primary" data-route-open>Batafsil ko‘rish</button>
        <button class="btn btn-sm btn-ghost" data-route-fs type="button">${icon('maximize', 14)}<span data-fs-text>To'liq ekran</span></button>
        <a class="btn btn-sm btn-ghost" href="${routeLink(report)}" target="_blank" rel="noopener">${icon('external', 14)} Google Maps</a>
      </div>`;
    panel.querySelector('[data-route-close]')?.addEventListener('click', clearRoutePanel);
    panel.querySelector('[data-route-open]')?.addEventListener('click', () => openDrawer(report.id));
    panel.querySelectorAll('[data-route-fs]').forEach((b) => b.addEventListener('click', () => fs.toggle()));
    fs.sync();
    openReportPopup(map, report);
    if (ctrl) {
      const arrowEl = panel.querySelector('[data-rnav-arrow]');
      const distEl = panel.querySelector('[data-rnav-dist]');
      const instrEl = panel.querySelector('[data-rnav-instr]');
      const barEl = panel.querySelector('[data-rnav-bar]');
      const remDistEl = panel.querySelector('[data-rnav-remain-dist]');
      const remDurEl = panel.querySelector('[data-rnav-remain-dur]');
      const playBtn = panel.querySelector('[data-rnav-play]');
      const followBtn = panel.querySelector('[data-rnav-follow]');
      const speedBtn = panel.querySelector('[data-rnav-speed]');
      const restartBtn = panel.querySelector('[data-rnav-restart]');
      let lastArrow = '';

      playBtn?.addEventListener('click', () => ctrl.togglePlay());
      followBtn?.addEventListener('click', () => {
        if (!ctrl.getState().follow) map.closePopup();
        ctrl.toggleFollow();
      });
      speedBtn?.addEventListener('click', () => ctrl.cycleSpeed());
      restartBtn?.addEventListener('click', () => ctrl.restart());

      rnavUnsub = ctrl.onUpdate((nav) => {
        if (seq !== routeSeq) return;
        if (arrowEl && lastArrow !== nav.arrow) {
          lastArrow = nav.arrow;
          arrowEl.innerHTML = navArrowSvg(nav.arrow);
        }
        if (distEl) distEl.textContent = nav.arrived ? 'Manzil!' : (nav.distToNext > 0 ? formatDistance(nav.distToNext) : 'Hozir');
        if (instrEl) instrEl.textContent = nav.instruction;
        if (barEl) barEl.style.width = `${nav.progress}%`;
        if (remDistEl) remDistEl.textContent = nav.arrived ? '0 m' : formatDistance(nav.remainDist);
        if (remDurEl) remDurEl.textContent = nav.arrived ? 'Yetib keldi' : `~${formatDuration(nav.remainDur)}`;
        if (playBtn) {
          playBtn.innerHTML = nav.playing
            ? `${icon('pause', 13)}<span>To'xtatish</span>`
            : `${icon('play', 13)}<span>${nav.arrived ? 'Qaytadan' : 'Yurish'}</span>`;
        }
        if (followBtn) followBtn.classList.toggle('active', nav.follow);
        if (speedBtn) speedBtn.textContent = `${nav.speed}x`;
      });
      ctrl.play();
    }
  }

  window.__eco = window.__eco || {};
  window.__eco.refreshMapView = async () => {
    try {
      const [m, d] = await Promise.all([api('/api/meta'), api(mapQuery())]);
      state.meta = m; state.stats = m.stats; all = d.reports;
      apply();
    } catch { /* ignore */ }
  };

  function filtered() {
    const term = filters.q.toLowerCase();
    return all.filter((r) => {
      if (filters.category && r.category !== filters.category) return false;
      if (filters.status && r.status !== filters.status) return false;
      if (filters.district && r.district !== filters.district) return false;
      if (term && !(`${r.description} ${r.address || ''} ${r.mahalla || ''} ${r.district || ''} #${r.id}`.toLowerCase().includes(term))) return false;
      return true;
    });
  }

  function listHtml(list) {
    if (!list.length) {
      return `<div class="empty small">${icon('search', 28)}<p>Filtrlarga mos xabar topilmadi</p><button class="link-btn" data-clear>Filtrlarni tozalash</button></div>`;
    }
    return list.map((r) => {
      const cat = catMeta(r.category);
      const actions = user.role === 'user' ? (r.is_mine ? 'Sizning xabaringiz' : '') : '';
      return `<button class="map-list-item ${selectedId === r.id ? 'active' : ''}" data-id="${r.id}">
        <div class="mli-photo">${r.photo ? `<img src="${esc(r.photo)}" alt="">` : `<span>${cat.emoji}</span>`}</div>
        <div class="mli-body">
          <div class="mli-top"><span class="mli-cat" style="color:${cat.color}">${cat.emoji} ${esc(cat.label)}</span>${statusBadge(r.status)}</div>
          <p>${esc(truncate(r.description, 88))}</p>
          <div class="mli-meta">${icon('mapPin', 13)} ${esc(r.district || '—')}${r.mahalla ? ' · ' + esc(r.mahalla) : ''}<span>·</span>${timeAgo(r.created_at)}${actions ? `<em>${esc(actions)}</em>` : ''}</div>
          ${r.rating != null ? `<div class="mli-extra">${ratingBadge(r)}</div>` : ''}
        </div>
      </button>`;
    }).join('');
  }

  function apply() {
    clearRoutePanel();
    const list = filtered();
    q('[data-count]').textContent = `${list.length} ta xabar`;
    q('[data-list]').innerHTML = listHtml(list);
    q('[data-list]').querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => {
      const r = list.find((x) => x.id === Number(b.dataset.id));
      if (r) {
        showRouteFor(r);
        if (window.innerWidth <= 900) q('.map-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }));
    q('[data-clear]')?.addEventListener('click', async () => {
      filters.q = ''; filters.category = ''; filters.status = ''; filters.district = '';
      q('[data-search]') && (q('[data-search]').value = '');
      q('[data-category]').value = '';
      const distSel = q('[data-district]'); if (distSel) distSel.value = '';
      q('[data-statuses]').querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.status === ''));
      await reloadReports();
      if (map) flyToRegion(map, '');
      apply();
    });
    if (map) renderMarkers(map, list, {
      onOpen: (r) => openDrawer(r.id),
      onSelect: (r) => showRouteFor(r),
    });
  }

  q('[data-category]').addEventListener('change', (e) => { filters.category = e.target.value; apply(); });
  q('[data-district]')?.addEventListener('change', async (e) => {
    filters.district = e.target.value;
    await reloadReports();
    if (map) flyToRegion(map, filters.district);
    apply();
  });
  q('[data-statuses]').querySelectorAll('.chip').forEach((chip) => chip.addEventListener('click', () => {
    q('[data-statuses]').querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    filters.status = chip.dataset.status;
    apply();
  }));
  q('[data-new]')?.addEventListener('click', () => openReportForm({
    onCreated: async () => {
      try {
        const [m, d] = await Promise.all([api('/api/meta'), api(mapQuery())]);
        state.meta = m; state.stats = m.stats; all = d.reports;
        apply();
      } catch { /* ignore */ }
    },
  }));

  apply();
}

/* --------------------------------- MINE VIEW ------------------------------- */

export async function renderMineView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Xabarlaringiz yuklanmoqda…');
  let meta, data;
  try {
    [meta, data] = await Promise.all([api('/api/meta'), api('/api/reports?mine=1&limit=200')]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.meta = meta;
  const mine = data.reports;
  const counts = { all: mine.length };
  for (const k of Object.keys(STATUS)) counts[k] = mine.filter((r) => r.status === k).length;
  const myRatings = mine.filter((r) => r.rating != null).map((r) => r.rating);
  const myAvgRating = myRatings.length ? (Math.round((myRatings.reduce((a, b) => a + b, 0) / myRatings.length) * 10) / 10) : null;
  let active = 'all';

  view.innerHTML = `
    <div class="page">
      <div class="stats-grid four">
        ${statCard('Jami xabarlarim', mine.length, 'send', 'green')}
        ${statCard('Ko\'rib chiqilmoqda', counts.new, 'clock', 'blue', 'Moderator tekshiruvi kutilmoqda')}
        ${statCard('Jarayonda', counts.approved + counts.in_progress, 'truck', 'amber', 'Tasdiqlangan yoki bajarilmoqda')}
        ${statCard('Hal qilindi', counts.resolved, 'checkCircle', 'teal', myAvgRating != null ? `${myRatings.length} ta baho · o'rtacha ${myAvgRating}/5` : `${counts.rejected} ta rad etilgan`)}
      </div>
      <div class="section-head">
        <div>
          <h2>Yuborgan xabarlaringiz</h2>
          <p>Har bir xabar holatini bosqichma-bosqich kuzatib boring</p>
        </div>
        <button class="btn btn-primary" data-new>${icon('plus', 16)} Yangi xabar</button>
      </div>
      <div class="filter-tabs" data-tabs>
        <button class="ftab active" data-st="all">Barchasi <b>${counts.all}</b></button>
        ${Object.keys(STATUS).map((k) => `<button class="ftab" data-st="${k}"><i style="background:${STATUS[k].dot}"></i>${STATUS[k].label} <b>${counts[k]}</b></button>`).join('')}
      </div>
      <div class="mine-grid" data-grid></div>
    </div>`;

  const grid = view.querySelector('[data-grid]');
  function draw() {
    const list = active === 'all' ? mine : mine.filter((r) => r.status === active);
    if (!list.length) {
      grid.innerHTML = `<div class="empty full">${icon('fileText', 34)}<h3>Xabarlar topilmadi</h3>
        <p>${active === 'all' ? 'Siz hali ekologik muammo haqida xabar yubormagansiz.' : 'Bu holatdagi xabarlar yo\'q.'}</p>
        ${active === 'all' ? `<button class="btn btn-primary" data-new2>${icon('plus', 16)} Birinchi xabarni yuborish</button>` : ''}</div>`;
      grid.querySelector('[data-new2]')?.addEventListener('click', openNew);
      return;
    }
    grid.innerHTML = list.map((r) => {
      const cat = catMeta(r.category);
      return `<article class="mine-card" data-id="${r.id}">
        <div class="mc-photo">
          ${r.photo ? `<img src="${esc(r.photo)}" alt="">` : `<span>${cat.emoji}</span>`}
          <div class="mc-badge">${statusBadge(r.status)}</div>
        </div>
        <div class="mc-body">
          <div class="mc-cat" style="color:${cat.color}">${cat.emoji} ${esc(cat.label)} <span>#${r.id}</span></div>
          <p>${esc(truncate(r.description, 120))}</p>
          <div class="mc-loc">${icon('mapPin', 14)} ${esc(r.district || '—')}${r.mahalla ? ' · ' + esc(r.mahalla) : ''}</div>
          ${r.rating != null ? `<div class="mc-rate">${ratingBadge(r)}</div>` : r.status === 'resolved' ? `<div class="mc-rate"><span class="rate-pending">${icon('star', 13)} Baholash kutilmoqda</span></div>` : ''}
          <div class="mc-foot">
            <span>${timeAgo(r.created_at)}</span>
            <span class="mc-link">Holatni kuzatish ${icon('arrowRight', 14)}</span>
          </div>
        </div>
      </article>`;
    }).join('');
    grid.querySelectorAll('[data-id]').forEach((c) => c.addEventListener('click', () => {
      openReportDrawer(Number(c.dataset.id), { onChanged: () => renderMineView() });
    }));
  }
  const openNew = () => openReportForm({ onCreated: () => renderMineView() });
  view.querySelector('[data-new]').addEventListener('click', openNew);
  view.querySelectorAll('[data-st]').forEach((t) => t.addEventListener('click', () => {
    active = t.dataset.st;
    view.querySelectorAll('[data-st]').forEach((x) => x.classList.toggle('active', x === t));
    draw();
  }));
  draw();
}

/* -------------------------------- QUEUE VIEW ------------------------------- */

export async function renderQueueView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Moderatsiya navbati yuklanmoqda…');
  let meta, data;
  try {
    [meta, data] = await Promise.all([api('/api/meta'), api('/api/reports?scope=queue&limit=200')]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.meta = meta;
  const st = meta.stats;
  let queue = data.reports;
  let category = '';
  let term = '';

  const today = queue.filter((r) => new Date(r.created_at).toDateString() === new Date().toDateString()).length;

  view.innerHTML = `
    <div class="page">
      <div class="stats-grid four">
        ${statCard('Yangi xabarlar', st.by_status.new, 'clock', 'blue', 'Moderator qarorini kutmoqda')}
        ${statCard('Rad etilganlar', st.by_status.rejected, 'xCircle', 'red', 'Moderatsiya natijasi')}
        ${statCard('Bugun kelgan', today, 'calendar', 'amber', 'So\'nggi 24 soatda')}
        ${statCard('Tasdiqlangan', st.by_status.approved, 'checkCircle', 'green', `${st.by_status.resolved} ta hal qilingan`)}
      </div>
      <div class="toolbar">
        <div class="searchbox">${icon('search', 17)}<input data-q placeholder="Tavsif, manzil yoki #ID bo'yicha qidirish..."></div>
        <select class="input input-sm" data-cat>
          <option value="">Barcha kategoriyalar</option>
          ${meta.categories.map((c) => `<option value="${esc(c.key)}">${c.emoji} ${esc(c.label)}</option>`).join('')}
        </select>
        <button class="icon-btn" data-reload title="Yangilash">${icon('refresh', 17)}</button>
      </div>
      <div class="queue-list" data-list></div>
    </div>`;

  const listEl = view.querySelector('[data-list]');
  const q = (s) => view.querySelector(s);

  const open = (id) => openReportDrawer(id, { onChanged: () => renderQueueView() });

  function draw() {
    let list = queue.slice();
    if (category) list = list.filter((r) => r.category === category);
    if (term) {
      const t = term.toLowerCase();
      list = list.filter((r) => `${r.description} ${r.district || ''} ${r.mahalla || ''} ${r.address || ''} #${r.id} ${r.reporter.name}`.toLowerCase().includes(t));
    }
    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    if (!list.length) {
      listEl.innerHTML = `<div class="empty full">${icon('checkCircle', 38)}<h3>Navbat bo'sh!</h3>
        <p>${queue.length ? 'Filtrlarga mos xabar topilmadi.' : 'Barcha yangi xabarlar ko\'rib chiqilgan. Ajoyib ish!'}</p></div>`;
      return;
    }
    listEl.innerHTML = list.map((r) => {
      const cat = catMeta(r.category);
      return `<article class="queue-row" data-id="${r.id}">
        <div class="qr-photo">${r.photo ? `<img src="${esc(r.photo)}" alt="">` : `<span>${cat.emoji}</span>`}</div>
        <div class="qr-main">
          <div class="qr-top">
            <span class="qr-cat" style="color:${cat.color}">${cat.emoji} ${esc(cat.label)}</span>
            <span class="qr-id">#${r.id}</span>
            <span class="muted small">${timeAgo(r.created_at)}</span>
          </div>
          <p class="qr-desc">${esc(truncate(r.description, 170))}</p>
          <div class="qr-meta">
            <span>${icon('mapPin', 13)} ${esc(r.district || '—')}${r.mahalla ? ' · ' + esc(r.mahalla) : ''}</span>
            <span>${icon('users', 13)} ${esc(r.reporter.name)}</span>
          </div>
        </div>
        <div class="qr-side">
          <span class="btn btn-sm btn-ghost qr-btn">Ko'rib chiqish ${icon('chevronRight', 15)}</span>
        </div>
      </article>`;
    }).join('');
    listEl.querySelectorAll('[data-id]').forEach((row) => row.addEventListener('click', () => open(Number(row.dataset.id))));
  }

  q('[data-q]').addEventListener('input', debounce((e) => { term = e.target.value.trim(); draw(); }, 250));
  q('[data-cat]').addEventListener('change', (e) => { category = e.target.value; draw(); });
  q('[data-reload]').addEventListener('click', () => renderQueueView());
  draw();
}

/* ------------------------------- REPORTS VIEW ------------------------------ */

export async function renderReportsView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Xabarlar yuklanmoqda…');
  let meta, data;
  try {
    [meta, data] = await Promise.all([api('/api/meta'), api('/api/reports?scope=map&limit=200')]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.meta = meta;
  const all = data.reports;
  const f = { q: '', status: '', category: '', district: '' };

  view.innerHTML = `
    <div class="page">
      <div class="toolbar">
        <div class="searchbox">${icon('search', 17)}<input data-q placeholder="Tavsif, manzil yoki #ID..."></div>
        <select class="input input-sm" data-status>
          <option value="">Barcha holatlar</option>
          ${Object.entries(STATUS).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('')}
        </select>
        <select class="input input-sm" data-cat>
          <option value="">Barcha kategoriyalar</option>
          ${meta.categories.map((c) => `<option value="${esc(c.key)}">${c.emoji} ${esc(c.label)}</option>`).join('')}
        </select>
        <select class="input input-sm" data-district>
          <option value="">Barcha hududlar</option>
          ${meta.districts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
        </select>
        <span class="toolbar-spacer"></span>
        <span class="muted small" data-count></span>
        <a class="btn btn-ghost btn-sm" href="/api/admin/export.csv" download>${icon('download', 15)} CSV yuklab olish</a>
      </div>
      <div class="table-card">
        <div class="table-head reports-table">
          <span>Xabar</span><span>Kategoriya</span><span>Hudud</span><span>Muallif</span><span>Sana</span><span>Holat</span>
        </div>
        <div data-rows></div>
      </div>
    </div>`;

  const rows = view.querySelector('[data-rows]');
  const q = (s) => view.querySelector(s);
  const open = (id) => openReportDrawer(id, { onChanged: () => renderReportsView() });

  function draw() {
    const t = f.q.toLowerCase();
    const list = all.filter((r) => {
      if (f.status && r.status !== f.status) return false;
      if (f.category && r.category !== f.category) return false;
      if (f.district && r.district !== f.district) return false;
      if (t && !(`${r.description} ${r.district || ''} ${r.mahalla || ''} ${r.address || ''} #${r.id} ${r.reporter.name}`.toLowerCase().includes(t))) return false;
      return true;
    });
    q('[data-count]').textContent = `${list.length} / ${all.length} xabar`;
    if (!list.length) {
      rows.innerHTML = `<div class="empty full">${icon('search', 32)}<h3>Xabar topilmadi</h3><p>Filtrlarni o'zgartirib qayta urinib ko'ring.</p></div>`;
      return;
    }
    rows.innerHTML = list.map((r) => {
      const cat = catMeta(r.category);
      return `<button class="table-row reports-table" data-id="${r.id}">
        <span class="tr-report">
          <img src="${esc(r.photo)}" alt="">
          <span><strong>#${r.id}</strong> ${esc(truncate(r.description, 58))}</span>
        </span>
        <span><em class="cat-dot" style="background:${cat.color}"></em>${cat.emoji} ${esc(cat.label)}</span>
        <span>${esc(r.district || '—')}${r.mahalla ? `<small>${esc(r.mahalla)}</small>` : ''}</span>
        <span>${esc(r.reporter.name)}</span>
        <span>${fmtDate(r.created_at)}</span>
        <span>${statusBadge(r.status)}</span>
      </button>`;
    }).join('');
    rows.querySelectorAll('[data-id]').forEach((row) => row.addEventListener('click', () => open(Number(row.dataset.id))));
  }

  q('[data-q]').addEventListener('input', debounce((e) => { f.q = e.target.value.trim(); draw(); }, 250));
  q('[data-status]').addEventListener('change', (e) => { f.status = e.target.value; draw(); });
  q('[data-cat]').addEventListener('change', (e) => { f.category = e.target.value; draw(); });
  q('[data-district]').addEventListener('change', (e) => { f.district = e.target.value; draw(); });
  draw();
}

/* -------------------------------- DRIVER VIEW ------------------------------ */

export async function renderDriverView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Vazifalar xaritasi yuklanmoqda…');
  let meta, data, meData = { assignments: [], truck_status: 'available' };
  try {
    [meta, data, meData] = await Promise.all([
      api('/api/meta'),
      api('/api/reports?scope=driver&limit=200'),
      api('/api/driver/me').catch(() => meData),
    ]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.meta = meta;
  state.reports = data.reports;
  const tasks = data.reports;
  const myAssignments = meData.assignments || [];
  let truckStatus = meData.truck_status || state.user.truck_status || 'available';
  let truckNote = meData.truck_status_note || '';
  let truckAt = meData.truck_status_at || null;
  if (meData.truck_status) {
    state.user.truck_status = meData.truck_status;
    state.user.truck_status_note = meData.truck_status_note;
    state.user.truck_status_at = meData.truck_status_at;
  }
  function isMyReport(r) {
    if (!myAssignments.length) return false;
    const sN = normStreetClient(r.street || String(r.address || '').split(',')[0]);
    const aN = normStreetClient(r.address);
    return myAssignments.some((a) => {
      if (a.district && r.district && a.district !== r.district) return false;
      const an = normStreetClient(a.street);
      return !!an && (sN === an || aN.includes(an));
    });
  }
  let tab = 'all';
  let activeId = null;
  let routeSeq = 0;
  let navUnsub = null;

  view.innerHTML = `
    <div class="driver-page">
      <aside class="driver-side">
        <div class="driver-head">
          <div class="live"><span class="live-dot"></span><div><strong>Real vaqtda kuzatuv</strong><span data-live-text>Ulangan · yangi vazifalar avtomatik keladi</span></div></div>
          <span class="driver-count" data-count>${tasks.length}</span>
        </div>
        <div class="driver-street-panel">
          <div class="dsp-row">${icon('mapPin', 16)}<div><strong>Mening ko'cham</strong><span>${myAssignments.length ? myAssignments.map((a) => `${esc(a.street)}${a.district ? ' (' + esc(a.district) + ')' : ''}`).join(' • ') : "Ko'cha biriktirilmagan"}</span></div></div>
          ${myAssignments.length ? '' : `<p class="dsp-warn">Moderator sizga ko'cha biriktirgach, vazifalar shu yerda chiqadi. Hozircha xarita bo'sh.</p>`}
        </div>
        <div class="driver-status-panel" data-status-panel>
          <div class="dsp-status-head"><span>${icon('truck', 15)} Mashina holati</span><span data-ts-badge>${driverStatusBadge(truckStatus, truckNote)}</span></div>
          <label class="field"><span class="field-label">O'z holatingizni belgilang</span>
            <select class="input" data-truck-select>
              ${Object.entries(DRIVER_STATUS).map(([k, v]) => `<option value="${k}" ${k === truckStatus ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
            </select>
          </label>
          <input class="input" data-truck-note placeholder="Izoh (ixtiyoriy): mashina to'ldi, poligonga ketyapman..." value="${esc(truckNote || '')}">
          <button class="btn btn-primary btn-sm btn-block" data-truck-save type="button">${icon('check', 15)} Holatni saqlash</button>
          <small class="muted" data-ts-at>${truckAt ? 'Yangilangan: ' + fmtDate(truckAt) : 'Holat hali belgilanmagan'}</small>
        </div>
        <div class="driver-tabs">
          <button class="ftab active" data-tab="all">Barchasi <b>${tasks.length}</b></button>
          <button class="ftab" data-tab="approved">Yangi <b>${tasks.filter((t) => t.status === 'approved').length}</b></button>
          <button class="ftab" data-tab="in_progress">Jarayonda <b>${tasks.filter((t) => t.status === 'in_progress').length}</b></button>
        </div>
        <div class="driver-list" data-list></div>
      </aside>
      <div class="driver-map-wrap">
        <div class="map-canvas" id="driverMap"></div>
        <div class="driver-legend">
          <span><i style="background:#22c55e"></i>Yangi vazifa</span>
          <span><i style="background:#f59e0b"></i>Jarayonda</span>
        </div>
        <div class="driver-hint">${icon('info', 15)} Marshrut haydovchi joylashuvidan chiziladi</div>
        <div class="nav-hud" data-nav-hud hidden></div>
        <button class="map-fs-btn" data-map-fs type="button" title="To'liq ekran">${icon('maximize', 15)}<span data-fs-text>To'liq ekran</span></button>
        <button class="map-loc-btn" data-locate title="Mening joylashuvimdan marshrut chiziladi">${icon('mapPin', 15)}<span data-loc-text>Mening joylashuvim</span></button>
        <div class="driver-sheet" data-sheet hidden></div>
      </div>
    </div>`;

  let map = null;
  try {
    const firstRegion = (myAssignments.find((a) => a.district)?.district) || '';
    const regionC = regionCenter(firstRegion);
    map = initMap(view.querySelector('#driverMap'), { center: regionC ? regionC.coords : UZBEKISTAN_CENTER, zoom: regionC ? regionC.zoom : 6 });
    state.map = map;
  } catch (err) { console.warn(err); }

  const fs = setupMapFullscreen(view.querySelector('.driver-map-wrap'), () => map);
  view.querySelector('[data-map-fs]')?.addEventListener('click', () => fs.toggle());

  const listEl = view.querySelector('[data-list]');
  const sheet = view.querySelector('[data-sheet]');

  function syncLocBtn(loc) {
    const btn = view.querySelector('[data-locate]');
    const txt = view.querySelector('[data-loc-text]');
    if (!btn) return;
    btn.classList.toggle('active', !!loc);
    if (txt) txt.textContent = loc ? 'Joylashuv aniqlandi' : 'Mening joylashuvim';
  }

  // Saytga kirganda olingan joylashuv (marshrut shu nuqtadan chiziladi)
  const knownLoc = peekUserLocation();
  if (knownLoc && map) { drawUserLocationMarker(map, knownLoc); syncLocBtn(knownLoc); }
  window.__eco = window.__eco || {};
  window.__eco.onUserLocation = (loc) => {
    drawUserLocationMarker(map, loc);
    syncLocBtn(loc);
    const t = tasks.find((x) => x.id === activeId);
    if (t) showRouteFor(t);
  };
  view.querySelector('[data-locate]')?.addEventListener('click', async () => {
    const btn = view.querySelector('[data-locate]');
    btn.disabled = true;
    const loc = await getUserLocation({ force: true, timeout: 30000 });
    btn.disabled = false;
    if (loc) {
      state.userLoc = loc;
      drawUserLocationMarker(map, loc);
      syncLocBtn(loc);
      toast('Joylashuvingiz aniqlandi', 'success');
      const t = tasks.find((x) => x.id === activeId);
      if (t) showRouteFor(t);
    } else {
      toast('Joylashuvni aniqlab bo‘lmadi — brauzer sozlamalaridan ruxsat bering', 'warning');
    }
  });

  const tsPanel = view.querySelector('[data-status-panel]');
  tsPanel?.querySelector('[data-truck-save]')?.addEventListener('click', async () => {
    const sel = tsPanel.querySelector('[data-truck-select]');
    const noteEl = tsPanel.querySelector('[data-truck-note]');
    const btn = tsPanel.querySelector('[data-truck-save]');
    const status = sel.value;
    const note = noteEl.value.trim();
    btn.disabled = true;
    try {
      const res = await api('/api/driver/status', { method: 'PATCH', body: { status, note } });
      truckStatus = res.user.truck_status || status;
      truckNote = res.user.truck_status_note || '';
      truckAt = res.user.truck_status_at || null;
      state.user.truck_status = truckStatus;
      state.user.truck_status_note = truckNote;
      state.user.truck_status_at = truckAt;
      const badgeWrap = tsPanel.querySelector('[data-ts-badge]');
      if (badgeWrap) badgeWrap.innerHTML = driverStatusBadge(truckStatus, truckNote);
      const atEl = tsPanel.querySelector('[data-ts-at]');
      if (atEl) atEl.textContent = truckAt ? 'Yangilangan: ' + fmtDate(truckAt) : '';
      toast("Holat saqlandi: " + (DRIVER_STATUS[truckStatus]?.label || truckStatus), 'success');
    } catch (err) { toast(err.message, 'error'); } finally { btn.disabled = false; }
  });

  function visibleTasks() {
    return tab === 'all' ? tasks : tasks.filter((t) => t.status === tab);
  }

  function clearDriverNav() {
    if (navUnsub) { try { navUnsub(); } catch { /* ignore */ } navUnsub = null; }
    const hud = view.querySelector('[data-nav-hud]');
    if (hud) { hud.hidden = true; hud.innerHTML = ''; }
    const hint = view.querySelector('.driver-hint');
    if (hint) hint.hidden = false;
  }

  function showSheet(task) {
    activeId = task.id;
    const cat = catMeta(task.category);
    sheet.hidden = false;
    sheet.classList.remove('is-collapsed');
    sheet.innerHTML = `
      <div class="sheet-head">
        <div class="sheet-cat" style="color:${cat.color}">${cat.emoji} ${esc(cat.label)}</div>
        <div class="sheet-head-right">${statusBadge(task.status)}<button class="icon-btn" data-sheet-toggle type="button" aria-label="Yig'ish" title="Yig'ish / Ochish">${icon('chevronDown', 16)}</button><button class="icon-btn" data-sheet-fs type="button" aria-label="To'liq ekran" title="To'liq ekran">${icon('maximize', 16)}</button><button class="icon-btn" data-close-sheet aria-label="Yopish">${icon('close', 18)}</button></div>
      </div>
      ${task.photo ? `<img class="sheet-photo" src="${esc(task.photo)}" alt="Muammo rasmi">` : ''}
      <div class="sheet-body">
        <p class="sheet-desc">${esc(task.description)}</p>
        <div class="sheet-loc">
          <div class="sheet-loc-row">${icon('mapPin', 17)}<div><strong>${esc(task.address || task.mahalla || 'Manzil ko\'rsatilmagan')}</strong>
            <span>${esc(task.district || '')}${task.mahalla ? ' · ' + esc(task.mahalla) : ''} · #${task.id}</span></div></div>
          <div class="sheet-coords">${task.lat.toFixed(5)}, ${task.lng.toFixed(5)}</div>
        </div>
        <div class="sheet-route" data-route-info>${icon('route', 15)}<span>Marshrut chizilmoqda…</span></div>
        <div class="sheet-actions">
          <a class="btn btn-primary" href="${routeLink(task)}" target="_blank" rel="noopener">${icon('route', 17)} Tashqi xarita</a>
          <button class="btn btn-ghost" data-focus>${icon('navigation', 17)} Mashina ortidan</button>
        </div>
      </div>`;
    sheet.querySelector('[data-close-sheet]').addEventListener('click', () => {
      sheet.hidden = true; activeId = null; routeSeq++; clearDriverNav(); clearRoute(map);
    });
    sheet.querySelector('[data-sheet-toggle]')?.addEventListener('click', (e) => {
      const collapsed = sheet.classList.toggle('is-collapsed');
      e.currentTarget.innerHTML = icon(collapsed ? 'chevronUp' : 'chevronDown', 16);
    });
    sheet.querySelector('[data-sheet-fs]')?.addEventListener('click', () => fs.toggle());
    fs.sync();
    sheet.querySelector('[data-focus]').addEventListener('click', () => {
      const ctrl = map?._ecoNav;
      if (ctrl) {
        ctrl.setFollow(true);
        if (!ctrl.getState().playing && !ctrl.getState().liveGps) ctrl.play();
      } else {
        showRouteFor(task);
      }
    });
    showRouteFor(task);
  }

  async function showRouteFor(task) {
    if (!map || !task) return;
    const seq = ++routeSeq;
    if (navUnsub) { try { navUnsub(); } catch { /* ignore */ } navUnsub = null; }
    const info = await drawRoute(map, task);
    if (seq !== routeSeq || activeId !== task.id || !info) return;
    const ctrl = info.controller;
    const el = sheet.querySelector('[data-route-info]');
    const hud = view.querySelector('[data-nav-hud]');
    const hint = view.querySelector('.driver-hint');
    const fromText = info.fromSource === 'geo' ? 'Joylashuvingizdan' : 'Xarita markazidan';

    if (el) {
      el.innerHTML = `${icon('route', 15)}<span><strong data-sheet-rem>${formatDistance(info.distance)} · ~${formatDuration(info.duration)}</strong><small data-sheet-sub>${fromText}${info.mode === 'straight' ? ' · taxminiy chiziq' : ' · Yandex uslubida navigatsiya'}</small></span>`;
    }

    if (!ctrl || !hud) {
      openReportPopup(map, task);
      return;
    }

    if (hint) hint.hidden = true;
    hud.hidden = false;
    hud.innerHTML = `
      <div class="nav-hud-main">
        <div class="nav-turn-box" data-nav-arrow>${navArrowSvg('straight')}</div>
        <div class="nav-hud-copy">
          <div class="nav-hud-dist-row">
            <strong data-nav-dist>${formatDistance(info.distance)}</strong>
            <span class="nav-hud-badge" data-nav-mode>Navigatsiya</span>
          </div>
          <p data-nav-instr>Yo'nalishga tayyorlanmoqda…</p>
        </div>
        <div class="nav-hud-stats">
          <strong data-nav-eta>~${formatDuration(info.duration)}</strong>
          <span data-nav-rem>${formatDistance(info.distance)}</span>
        </div>
      </div>
      <div class="nav-progress"><i data-nav-bar style="width:0%"></i></div>
      <div class="nav-controls">
        <button class="nav-btn primary" data-nav-play type="button">${icon('pause', 14)}<span>To'xtatish</span></button>
        <button class="nav-btn active" data-nav-follow type="button">${icon('navigation', 14)}<span>Kuzatish</span></button>
        <button class="nav-btn" data-nav-speed type="button">1x</button>
        <button class="nav-btn" data-nav-restart type="button" title="Qaytadan">${icon('refresh', 14)}<span>Boshidan</span></button>
        <button class="nav-btn" data-nav-gps type="button" title="Haqiqiy GPS bilan yurish">${icon('mapPin', 14)}<span>GPS</span></button>
      </div>`;

    const arrowEl = hud.querySelector('[data-nav-arrow]');
    const distEl = hud.querySelector('[data-nav-dist]');
    const modeEl = hud.querySelector('[data-nav-mode]');
    const instrEl = hud.querySelector('[data-nav-instr]');
    const etaEl = hud.querySelector('[data-nav-eta]');
    const remEl = hud.querySelector('[data-nav-rem]');
    const barEl = hud.querySelector('[data-nav-bar]');
    const playBtn = hud.querySelector('[data-nav-play]');
    const followBtn = hud.querySelector('[data-nav-follow]');
    const speedBtn = hud.querySelector('[data-nav-speed]');
    const restartBtn = hud.querySelector('[data-nav-restart]');
    const gpsBtn = hud.querySelector('[data-nav-gps]');
    const sheetRem = sheet.querySelector('[data-sheet-rem]');
    const sheetSub = sheet.querySelector('[data-sheet-sub]');
    let lastArrow = '';
    let arrivedShown = false;

    playBtn?.addEventListener('click', () => ctrl.togglePlay());
    followBtn?.addEventListener('click', () => ctrl.toggleFollow());
    speedBtn?.addEventListener('click', () => ctrl.cycleSpeed());
    restartBtn?.addEventListener('click', () => { arrivedShown = false; ctrl.restart(); });
    gpsBtn?.addEventListener('click', () => {
      if (!navigator.geolocation) {
        toast('Qurilmada GPS qo‘llab-quvvatlanmaydi', 'warning');
        return;
      }
      ctrl.toggleLiveGps();
    });

    navUnsub = ctrl.onUpdate((nav) => {
      if (seq !== routeSeq || activeId !== task.id) return;
      if (arrowEl && lastArrow !== nav.arrow) {
        lastArrow = nav.arrow;
        arrowEl.innerHTML = navArrowSvg(nav.arrow);
      }
      if (distEl) distEl.textContent = nav.arrived ? 'Yetib keldingiz!' : (nav.distToNext > 0 ? formatDistance(nav.distToNext) : 'Hozir');
      if (instrEl) instrEl.textContent = nav.instruction;
      if (etaEl) etaEl.textContent = nav.arrived ? '0 daq' : `~${formatDuration(nav.remainDur)}`;
      if (remEl) remEl.textContent = nav.arrived ? '0 m' : formatDistance(nav.remainDist);
      if (barEl) barEl.style.width = `${nav.progress}%`;
      if (modeEl) {
        modeEl.textContent = nav.liveGps ? 'Jonli GPS' : (nav.arrived ? 'Manzil' : `${nav.speed}x demo`);
        modeEl.classList.toggle('is-gps', nav.liveGps);
      }
      if (playBtn) {
        playBtn.innerHTML = nav.playing
          ? `${icon('pause', 14)}<span>To'xtatish</span>`
          : `${icon('play', 14)}<span>${nav.arrived ? 'Qaytadan' : 'Yurish'}</span>`;
      }
      if (followBtn) {
        followBtn.classList.toggle('active', nav.follow);
        followBtn.innerHTML = nav.follow
          ? `${icon('navigation', 14)}<span>Kuzatish</span>`
          : `${icon('map', 14)}<span>Butun yo'l</span>`;
      }
      if (speedBtn) speedBtn.textContent = `${nav.speed}x`;
      if (gpsBtn) gpsBtn.classList.toggle('active', nav.liveGps);
      if (sheetRem) sheetRem.textContent = nav.arrived ? 'Manzilga yetib keldingiz' : `${formatDistance(nav.remainDist)} · ~${formatDuration(nav.remainDur)}`;
      if (sheetSub) sheetSub.textContent = nav.liveGps ? 'Jonli GPS kuzatuvi yoqilgan' : `${fromText} · ${nav.progress}% bosib o'tildi`;

      if (nav.arrived && !arrivedShown) {
        arrivedShown = true;
        openReportPopup(map, task);
      }
    });

    map.closePopup();
    ctrl.setFollow(true);
    ctrl.play();
  }

  function drawTabs() {
    view.querySelectorAll('[data-tab]').forEach((b) => {
      const key = b.dataset.tab;
      const n = key === 'all' ? tasks.length : tasks.filter((t) => t.status === key).length;
      const bEl = b.querySelector('b'); if (bEl) bEl.textContent = String(n);
    });
  }

  function drawList() {
    const list = visibleTasks();
    drawTabs();
    view.querySelector('[data-count]').textContent = String(list.length);
    if (!list.length) {
      listEl.innerHTML = `<div class="empty small">${icon('truck', 30)}<p>${myAssignments.length ? (tasks.length ? "Bu bo'limda vazifalar yo'q" : "Ko'changizda hozircha vazifa yo'q. Yangi xabar tasdiqlanganda shu yerda chiqadi.") : "Sizga hali ko'cha biriktirilmagan. Moderator ko'cha biriktirgach, vazifalar shu yerda chiqadi."}</p></div>`;
      return;
    }
    listEl.innerHTML = list.map((t) => {
      const cat = catMeta(t.category);
      return `<button class="task-card ${activeId === t.id ? 'active' : ''} ${t.status === 'approved' ? 'is-new' : ''}" data-id="${t.id}" style="--cc:${cat.color}">
        <div class="task-top"><span class="task-cat">${cat.emoji} ${esc(cat.label)}</span>${statusBadge(t.status)}</div>
        <p class="task-desc">${esc(truncate(t.description, 95))}</p>
        <div class="task-loc">${icon('mapPin', 14)} ${esc(t.address || t.mahalla || t.district || 'Manzil yo\'q')}</div>
        <div class="task-foot"><span class="task-id">#${t.id} · ${timeAgo(t.created_at)}</span><span class="task-go">Xaritada ko'rish ${icon('arrowRight', 13)}</span></div>
      </button>`;
    }).join('');
    listEl.querySelectorAll('[data-id]').forEach((card) => card.addEventListener('click', () => {
      const task = tasks.find((t) => t.id === Number(card.dataset.id));
      if (!task) return;
      activeId = task.id;
      listEl.querySelectorAll('.task-card').forEach((c) => c.classList.toggle('active', c === card));
      showSheet(task);
      if (window.innerWidth <= 900) view.querySelector('.driver-map-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  function drawMarkers() {
    if (!map) return;
    renderMarkers(map, visibleTasks(), {
      onOpen: (task) => { activeId = task.id; showSheet(task); drawList(); },
      onSelect: (task) => { activeId = task.id; showSheet(task); drawList(); },
    });
  }

  view.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab;
    view.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    sheet.hidden = true; activeId = null; routeSeq++; clearDriverNav(); clearRoute(map);
    drawList(); drawMarkers();
  }));

  window.__eco = window.__eco || {};
  window.__eco.driverNewTask = (report) => {
    if (!isMyReport(report)) return;
    const exists = tasks.some((t) => t.id === report.id);
    if (!exists) tasks.unshift(report);
    else tasks[tasks.indexOf(tasks.find((t) => t.id === report.id))] = report;
    drawList(); drawMarkers();
    if (report.status === 'approved' || report.status === 'in_progress') {
      showSheet(report);
      activeId = report.id;
      drawList();
    }
    const live = view.querySelector('[data-live-text]');
    if (live) live.textContent = `Oxirgi vazifa: #${report.id} · ${timeAgo(report.created_at)}`;
  };
  window.__eco.driverSetLive = (text) => {
    const live = view.querySelector('[data-live-text]');
    if (live) live.textContent = text;
  };

  function dist2(a, b) {
    const dLat = a.lat - b.lat;
    const dLng = a.lng - b.lng;
    return dLat * dLat + dLng * dLng;
  }

  // Kirishda avtomatik marshrut: biriktirilgan ko'chadagi eng yaqin
  // (joylashuv ma'lum bo'lsa) yoki jarayondagi/yangi vazifaga yo'l chiziladi.
  function pickAutoTask() {
    if (!tasks.length) return null;
    const candidates = myAssignments.length ? tasks.filter((t) => isMyReport(t)) : tasks;
    if (!candidates.length) return null;
    const loc = peekUserLocation() || state.userLoc;
    if (loc) return candidates.reduce((best, t) => (dist2(loc, t) < dist2(loc, best) ? t : best), candidates[0]);
    return candidates.find((t) => t.status === 'in_progress') || candidates[0];
  }

  function startAutoRoute() {
    const task = pickAutoTask();
    if (!task) return;
    activeId = task.id;
    drawList();
    showSheet(task);
    const hint = view.querySelector('.driver-hint');
    if (hint) hint.innerHTML = `${icon('route', 15)} Marshrut avtomatik chizildi: ${esc(task.street || task.address || task.district || '')}`;
  }

  drawList();
  drawMarkers();
  startAutoRoute();
}

/* --------------------------- ASSIGNMENTS VIEW ------------------------------ */

export async function renderAssignmentsView() {
  const view = document.getElementById('view');
  view.innerHTML = loading("Ko'chalar va haydovchilar yuklanmoqda…");
  let assignData, streetsData, meta;
  try {
    [assignData, streetsData, meta] = await Promise.all([api('/api/assignments'), api('/api/streets'), api('/api/meta')]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.meta = meta;
  const assignments = assignData.assignments || [];
  const drivers = assignData.drivers || [];
  const streets = streetsData.streets || [];
  const unassigned = streets.filter((s) => !s.assigned_driver_id);
  const unassignedOpen = unassigned.reduce((sum, s) => sum + (s.open_count || 0), 0);
  const fullDrivers = drivers.filter((d) => d.truck_status === 'full');

  view.innerHTML = `
    <div class="page">
      <div class="stats-grid four">
        ${statCard('Haydovchilar', drivers.length, 'truck', 'blue', `${fullDrivers.length} tasining mashinasi to'lgan`)}
        ${statCard("Biriktirilgan ko'chalar", assignments.length, 'mapPin', 'green', "Har bir ko'chada bitta haydovchi")}
        ${statCard("Haydovchisiz ko'chalar", unassigned.length, 'alert', 'amber', `${unassignedOpen} ta ochiq vazifa kutmoqda`)}
        ${statCard("Mashina to'ldi", fullDrivers.length, 'trash', 'red', "Holatini 'to'ldi' qilgan haydovchilar")}
      </div>

      <section class="card assign-form-card">
        <div class="card-head"><div><h3>${icon('plus', 18)} Yangi biriktirish</h3><p>Haydovchini tanlang va unga ko'chani yozing. Bir ko'chaga faqat bitta haydovchi biriktiriladi.</p></div><button class="btn btn-primary" data-add-driver type="button">${icon('plus', 16)} Yangi haydovchi</button></div>
        <div class="form-grid assign-form">
          <label class="field"><span class="field-label">Haydovchi</span>
            <select class="input" data-driver>
              <option value="">Tanlang</option>
              ${drivers.map((d) => `<option value="${d.id}">${esc(d.name)} — ${esc(d.truck_status_label || d.truck_status)}</option>`).join('')}
            </select>
          </label>
          <label class="field"><span class="field-label">Ko'cha</span>
            <input class="input" data-street list="streetList" placeholder="Masalan: Bobur ko'chasi">
            <datalist id="streetList">${streets.map((s) => `<option value="${esc(s.street)}">${esc(s.district || '')}${s.mahalla ? ' · ' + esc(s.mahalla) : ''} · ${s.open_count} ta ochiq</option>`).join('')}</datalist>
          </label>
          <label class="field"><span class="field-label">Hudud (ixtiyoriy)</span>
            <select class="input" data-district><option value="">Barcha hududlar</option>${(meta.districts || []).map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select>
          </label>
          <label class="field"><span class="field-label">Mahalla (ixtiyoriy)</span>
            <input class="input" data-mahalla placeholder="Mahalla nomi">
          </label>
        </div>
        <div class="form-error" data-assign-error hidden></div>
        <div class="assign-actions"><button class="btn btn-primary" data-assign-submit>${icon('truck', 16)} Ko'chani biriktirish</button></div>
      </section>

      <section class="card">
        <div class="card-head"><div><h3>Biriktirilgan ko'chalar</h3><p>Haydovchi faqat shu ko'chadagi tasdiqlangan vazifalarni ko'radi</p></div><span class="badge soft">${assignments.length} ta</span></div>
        <div class="table-card assign-table-card">
          <div class="table-head assign-table"><span>Haydovchi</span><span>Ko'cha</span><span>Hudud</span><span>Mashina holati</span><span>Ochiq vazifalar</span><span>Biriktirgan</span><span></span></div>
          <div data-rows>
            ${assignments.map((a) => `<div class="table-row assign-table">
              <span class="tr-user"><span class="avatar sm" style="background:${avatarColor(a.driver_id)}">${initials(a.driver_name || '?')}</span><span><strong>${esc(a.driver_name || '—')}</strong><small>${esc(a.driver_email || '')}</small></span></span>
              <span><strong>${esc(a.street)}</strong>${a.mahalla ? `<small>${esc(a.mahalla)}</small>` : ''}</span>
              <span>${esc(a.district || 'Barcha')}</span>
              <span>${driverStatusBadge(a.truck_status, a.truck_status_note)}${a.truck_status_note ? `<small>${esc(truncate(a.truck_status_note, 40))}</small>` : a.truck_status_at ? `<small>${fmtDate(a.truck_status_at)}</small>` : ''}</span>
              <span><span class="badge ${a.open_count ? 'badge-green' : 'badge-gray'}">${a.open_count} ta</span></span>
              <span>${esc(a.created_by_name || '—')}<small>${fmtDate(a.created_at)}</small></span>
              <span class="tr-actions"><button class="btn btn-sm btn-ghost danger-text" data-del="${a.id}">${icon('trash', 14)} O'chirish</button></span>
            </div>`).join('') || `<div class="empty full">${icon('truck', 32)}<h3>Biriktiruvlar yo'q</h3><p>Yuqoridagi formadan birinchi haydovchini ko'chaga biriktiring.</p></div>`}
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div><h3>Haydovchisiz ko'chalar</h3><p>Xabarlar kelgan, lekin haydovchi biriktirilmagan ko'chalar</p></div></div>
        <div class="street-pick-list">
          ${unassigned.map((s) => `<div class="street-pick-row">
            <span class="street-pick-info">${icon('mapPin', 16)}<span><strong>${esc(s.street)}</strong><small>${esc(s.district || '—')}${s.mahalla ? ' · ' + esc(s.mahalla) : ''}</small></span></span>
            <span class="badge ${s.open_count ? 'badge-green' : 'badge-gray'}">${s.open_count} ta ochiq</span>
            <button class="btn btn-sm btn-ghost" data-pick="${esc(s.street)}" data-pick-district="${esc(s.district || '')}" data-pick-mahalla="${esc(s.mahalla || '')}">Biriktirish ${icon('chevronRight', 14)}</button>
          </div>`).join('') || `<div class="empty small">${icon('checkCircle', 28)}<p>Barcha ko'chalarga haydovchi biriktirilgan</p></div>`}
        </div>
      </section>
    </div>`;

  const q = (s) => view.querySelector(s);
  const errBox = q('[data-assign-error]');
  const showAssignError = (msg) => { errBox.textContent = msg || ''; errBox.hidden = !msg; };

  q('[data-assign-submit]')?.addEventListener('click', async () => {
    showAssignError('');
    const driverId = Number(q('[data-driver]').value);
    const street = q('[data-street]').value.trim();
    const district = q('[data-district]').value || null;
    const mahalla = q('[data-mahalla]').value.trim() || null;
    if (!driverId) return showAssignError('Haydovchini tanlang');
    if (street.length < 2) return showAssignError("Ko'cha nomini yozing (kamida 2 belgi)");
    const btn = q('[data-assign-submit]');
    btn.disabled = true;
    try {
      await api('/api/assignments', { method: 'POST', body: { driver_id: driverId, street, district, mahalla } });
      toast("Ko'cha haydovchiga biriktirildi", 'success');
      renderAssignmentsView();
    } catch (err) {
      showAssignError(err.message);
      toast(err.message, 'error');
      btn.disabled = false;
    }
  });

  view.querySelectorAll('[data-del]').forEach((btn) => btn.addEventListener('click', async () => {
    const id = Number(btn.dataset.del);
    const a = assignments.find((x) => x.id === id);
    const yes = await confirmAction({
      title: "Biriktiruvni o'chirish",
      message: `«${a?.street || ''}» ko'chasi ${a?.driver_name || 'haydovchi'}dan olinsinmi? U endi bu ko'chani ko'rmaydi.`,
      confirmText: "O'chirish", danger: true,
    });
    if (!yes) return;
    try {
      await api(`/api/assignments/${id}`, { method: 'DELETE' });
      toast("Biriktiruv o'chirildi", 'success');
      renderAssignmentsView();
    } catch (err) { toast(err.message, 'error'); }
  }));

  view.querySelectorAll('[data-pick]').forEach((btn) => btn.addEventListener('click', () => {
    q('[data-street]').value = btn.dataset.pick;
    if (btn.dataset.pickDistrict) q('[data-district]').value = btn.dataset.pickDistrict;
    if (btn.dataset.pickMahalla) q('[data-mahalla]').value = btn.dataset.pickMahalla;
    q('[data-driver]').focus();
    q('[data-driver]').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));

  q('[data-add-driver]')?.addEventListener('click', () => {
    const { root, close } = openModal({
      title: 'Yangi haydovchi',
      subtitle: "Yangi haydovchi hisobini qo'shing va parolni unga bering. Keyin ko'chani biriktiring.",
      size: 'md',
      body: `<div class="form-grid">
        <label class="field"><span class="field-label">To'liq ism</span><input class="input" data-name placeholder="Ism Familiya"></label>
        <label class="field"><span class="field-label">Email</span><input class="input" type="email" data-email placeholder="email@ecovision.uz"></label>
        <label class="field"><span class="field-label">Telefon</span><input class="input" data-phone placeholder="+998 90 123 45 67"></label>
        <label class="field"><span class="field-label">Hudud</span><select class="input" data-district><option value="">Tanlang</option>${(meta.districts || []).map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select></label>
        <label class="field"><span class="field-label">Mahalla</span><input class="input" data-mahalla placeholder="Mahalla nomi"></label>
        <label class="field"><span class="field-label">Boshlang'ich parol</span><input class="input" type="text" data-pass placeholder="Kamida 6 belgi"></label>
      </div>
      <div class="form-error" data-add-error hidden></div>`,
      footer: `<button class="btn btn-ghost" data-cancel>Bekor</button><button class="btn btn-primary" data-save>${icon('plus', 16)} Haydovchini qo'shish</button>`,
    });
    root.querySelector('[data-cancel]').addEventListener('click', close);
    root.querySelector('[data-save]').addEventListener('click', async () => {
      const errBox = root.querySelector('[data-add-error]');
      const showErr = (m) => { errBox.textContent = m; errBox.hidden = !m; };
      showErr('');
      const payload = {
        name: root.querySelector('[data-name]').value.trim(),
        email: root.querySelector('[data-email]').value.trim(),
        phone: root.querySelector('[data-phone]').value.trim() || null,
        district: root.querySelector('[data-district]').value || null,
        mahalla: root.querySelector('[data-mahalla]').value.trim() || null,
        password: root.querySelector('[data-pass]').value,
      };
      if (payload.name.length < 2) return showErr("Ism kamida 2 belgi bo'lishi kerak");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) return showErr("Email noto'g'ri");
      if (payload.password.length < 6) return showErr("Parol kamida 6 belgi bo'lishi kerak");
      const btn = root.querySelector('[data-save]');
      btn.disabled = true;
      try {
        const res = await api('/api/drivers', { method: 'POST', body: payload });
        toast(`Haydovchi qo'shildi: ${res.user?.name || payload.email}`, 'success');
        close();
        renderAssignmentsView();
      } catch (err) { showErr(err.message); toast(err.message, 'error'); btn.disabled = false; }
    });
  });
}

/* ------------------------------- ADMIN DASHBOARD --------------------------- */

function weekBars(reports) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push(d);
  }
  const labels = ['Yak', 'Du', 'Se', 'Cho', 'Pay', 'Ju', 'Sha'];
  const counts = days.map((d) => {
    const start = d.getTime();
    const end = start + 864e5;
    return reports.filter((r) => { const t = new Date(r.created_at).getTime(); return t >= start && t < end; }).length;
  });
  const max = Math.max(1, ...counts);
  return days.map((d, i) => ({ label: labels[d.getDay()], count: counts[i], h: Math.round((counts[i] / max) * 100), today: i === 6 }));
}

export async function renderDashboardView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Statistika yuklanmoqda…');
  let ov, data;
  try {
    [ov, data] = await Promise.all([api('/api/admin/overview'), api('/api/reports?scope=map&limit=200')]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.stats = ov.stats;
  const reports = data.reports;
  const st = ov.stats;
  const bars = weekBars(reports);
  const hour = new Date().getHours();
  const greet = hour < 6 ? 'Xayrli tun' : hour < 12 ? 'Xayrli tong' : hour < 18 ? 'Xayrli kun' : 'Xayrli kech';
  const totalCat = st.by_category.reduce((s, c) => s + c.c, 0) || 1;
  let acc = 0;
  const donutParts = st.by_category.map((c) => {
    const from = (acc / totalCat) * 360; acc += c.c; const to = (acc / totalCat) * 360;
    return `${catMeta(c.category).color} ${from}deg ${to}deg`;
  });
  const donut = donutParts.length ? `conic-gradient(${donutParts.join(',')})` : 'conic-gradient(#e2e8f0 0 360deg)';
  const maxDistrict = Math.max(1, ...st.by_district.map((d) => d.c));

  view.innerHTML = `
    <div class="page dashboard">
      <div class="hero-strip">
        <div>
          <span class="eyebrow dark"><i></i> ${fmtLongDate(new Date())}</span>
          <h2>${greet}, ${esc(state.user.name.split(' ')[0])}!</h2>
          <p>Platformada jami <strong>${st.total}</strong> ta xabar qayd etilgan, shundan <strong>${st.by_status.new}</strong> tasi moderatsiya kutmoqda.${ov.avg_rating != null ? ` Bajarilgan ishlarga o'rtacha baho: <strong>${ov.avg_rating}/5</strong> (${ov.rated_count} ta baho).` : ''}</p>
        </div>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#/queue">${icon('shield', 17)} Moderatsiya navbati</a>
          <a class="btn btn-ghost" href="/api/admin/export.csv" download>${icon('download', 17)} CSV eksport</a>
        </div>
      </div>

      <div class="stats-grid four">
        ${statCard('Jami xabarlar', st.total, 'mapPin', 'green', `Shu haftada +${ov.week_total}`)}
        ${statCard('Hal qilindi', st.by_status.resolved, 'checkCircle', 'teal', `Shu haftada +${ov.week_resolved} · ${st.resolved_rate}%`)}
        ${statCard('Foydalanuvchilar', ov.total_users, 'users', 'blue', `${ov.by_role.user || 0} aholi · ${(ov.by_role.moderator || 0) + (ov.by_role.driver || 0)} xodim`)}
        ${statCard('O\'rtacha hal qilish', ov.avg_resolution_hours != null ? ov.avg_resolution_hours + ' soat' : '—', 'clock', 'amber', `${st.by_status.rejected} ta rad etilgan`)}
      </div>

      <div class="dash-grid">
        <section class="card chart-card">
          <div class="card-head"><div><h3>So'nggi 7 kun faolligi</h3><p>Kunlik kelib tushgan xabarlar</p></div><span class="badge soft">${reports.length} ta xabar</span></div>
          <div class="bars">
            ${bars.map((b) => `<div class="bar-col ${b.today ? 'today' : ''}">
              <span class="bar-val">${b.count}</span>
              <div class="bar-track"><div class="bar-fill" style="height:${Math.max(4, b.h)}%"></div></div>
              <span class="bar-label">${b.label}</span>
            </div>`).join('')}
          </div>
        </section>

        <section class="card chart-card">
          <div class="card-head"><div><h3>Kategoriyalar bo'yicha</h3><p>Muammo turlari ulushi</p></div></div>
          <div class="donut-row">
            <div class="donut" style="background:${donut}"><div class="donut-hole"><strong>${st.total}</strong><span>jami</span></div></div>
            <div class="donut-legend">
              ${st.by_category.sort((a, b) => b.c - a.c).map((c) => { const cm = catMeta(c.category); return `<div><i style="background:${cm.color}"></i><span>${cm.emoji} ${esc(cm.label)}</span><b>${c.c}</b><em>${Math.round((c.c / totalCat) * 100)}%</em></div>`; }).join('') || '<p class="muted small">Ma\'lumot yo\'q</p>'}
            </div>
          </div>
        </section>
      </div>

      <div class="dash-grid">
        <section class="card">
          <div class="card-head"><div><h3>Hududlar bo'yicha</h3><p>Eng ko'p xabar tushgan hududlar</p></div></div>
          <div class="district-list">
            ${st.by_district.length ? st.by_district.map((d) => `<div class="district-row">
              <span class="dr-name">${esc(d.district)}</span>
              <div class="dr-bar"><div style="width:${Math.round((d.c / maxDistrict) * 100)}%"></div></div>
              <b>${d.c}</b>
            </div>`).join('') : '<p class="muted small">Ma\'lumot yo\'q</p>'}
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>So'nggi xabarlar</h3><p>Oxirgi kelib tushgan murojaatlar</p></div><a class="link-btn" href="#/reports">Barchasi ${icon('arrowRight', 13)}</a></div>
          <div class="recent-list">
            ${reports.slice(0, 6).map((r) => { const cm = catMeta(r.category); return `<button class="recent-row" data-id="${r.id}">
              <img src="${esc(r.photo)}" alt="">
              <div><strong>${cm.emoji} ${esc(cm.label)} <span>#${r.id}</span></strong><p>${esc(truncate(r.description, 62))}</p><small>${esc(r.district || '—')} · ${timeAgo(r.created_at)}${r.rating != null ? ` · ⭐ ${r.rating}/5` : ''}</small></div>
              ${statusBadge(r.status)}
            </button>`; }).join('') || '<div class="empty small">Xabarlar yo\'q</div>'}
          </div>
        </section>
      </div>

    </div>`;

  const open = (id) => openReportDrawer(id, { onChanged: () => renderDashboardView() });
  view.querySelectorAll('[data-id]').forEach((el) => el.addEventListener('click', () => open(Number(el.dataset.id))));
  view.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => open(Number(el.dataset.open))));
}

/* --------------------------------- USERS VIEW ------------------------------ */

export async function renderUsersView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Foydalanuvchilar yuklanmoqda…');
  let data;
  try { data = await api('/api/admin/users'); } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  const users = data.users;
  let term = '';
  let roleFilter = '';

  const counts = { all: users.length, blocked: users.filter((u) => u.blocked).length, staff: users.filter((u) => ['moderator', 'driver', 'admin'].includes(u.role)).length };

  view.innerHTML = `
    <div class="page">
      <div class="stats-grid three">
        ${statCard('Jami foydalanuvchilar', counts.all, 'users', 'green')}
        ${statCard('Xodimlar', counts.staff, 'shield', 'blue', 'Moderator, haydovchi, admin')}
        ${statCard('Bloklanganlar', counts.blocked, 'lock', 'red')}
      </div>
      <div class="toolbar">
        <div class="searchbox">${icon('search', 17)}<input data-q placeholder="Ism, email yoki telefon..."></div>
        <select class="input input-sm" data-role>
          <option value="">Barcha rollar</option>
          ${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
        </select>
        <span class="toolbar-spacer"></span>
        <span class="muted small" data-count></span>
        <button class="btn btn-primary btn-sm" data-add>${icon('plus', 16)} Foydalanuvchi qo'shish</button>
      </div>
      <div class="table-card">
        <div class="table-head users-table">
          <span>Foydalanuvchi</span><span>Rol</span><span>Hudud</span><span>Xabarlar</span><span>Ro'yxatdan o'tgan</span><span>Holat</span><span>Amallar</span>
        </div>
        <div data-rows></div>
      </div>
    </div>`;

  const rows = view.querySelector('[data-rows]');
  const q = (s) => view.querySelector(s);

  function draw() {
    const t = term.toLowerCase();
    const list = users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (t && !(`${u.name} ${u.email} ${u.phone || ''} ${u.district || ''}`.toLowerCase().includes(t))) return false;
      return true;
    });
    q('[data-count]').textContent = `${list.length} ta foydalanuvchi`;
    if (!list.length) {
      rows.innerHTML = `<div class="empty full">${icon('users', 32)}<h3>Foydalanuvchi topilmadi</h3><p>Qidiruv yoki filtrni o'zgartiring.</p></div>`;
      return;
    }
    rows.innerHTML = list.map((u) => {
      const self = u.id === state.user.id;
      return `<div class="table-row users-table">
        <span class="tr-user"><span class="avatar sm" style="background:${avatarColor(u.id)}">${initials(u.name)}</span>
          <span><strong>${esc(u.name)}${self ? ' <em class="you">(siz)</em>' : ''}</strong><small>${esc(u.email)}${u.phone ? ' · ' + esc(u.phone) : ''}</small></span></span>
        <span>${self ? `<span class="badge role-${u.role}">${ROLE_LABELS[u.role]}</span>` : `<select class="input input-sm role-select" data-role-change="${u.id}">
          ${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`}</span>
        <span>${esc(u.district || '—')}${u.mahalla ? `<small>${esc(u.mahalla)}</small>` : ''}</span>
        <span><b>${u.reports_count}</b> ta</span>
        <span>${fmtDate(u.created_at)}</span>
        <span>${u.blocked ? '<span class="badge badge-red">Bloklangan</span>' : '<span class="badge badge-green">Faol</span>'}</span>
        <span class="tr-actions">
          ${self ? '<span class="muted small">—</span>' : `
            <button class="btn btn-sm btn-ghost ${u.blocked ? '' : 'danger-text'}" data-block="${u.id}">${icon(u.blocked ? 'checkCircle' : 'lock', 14)} ${u.blocked ? 'Blokdan chiqarish' : 'Bloklash'}</button>
            <button class="icon-btn" data-reset="${u.id}" title="Parolni almashtirish">${icon('refresh', 16)}</button>`}
        </span>
      </div>`;
    }).join('');

    rows.querySelectorAll('[data-role-change]').forEach((sel) => sel.addEventListener('change', async () => {
      const id = Number(sel.dataset.roleChange);
      const role = sel.value;
      try {
        await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { role } });
        toast('Rol o\'zgartirildi', 'success');
        const u = users.find((x) => x.id === id); if (u) u.role = role;
      } catch (err) { toast(err.message, 'error'); renderUsersView(); }
    }));

    rows.querySelectorAll('[data-block]').forEach((btn) => btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.block);
      const u = users.find((x) => x.id === id);
      const block = !u.blocked;
      const yes = await confirmAction({
        title: block ? 'Foydalanuvchini bloklash' : 'Blokdan chiqarish',
        message: block ? `${u.name} tizimga kira olmaydi va uning sessiyalari yopiladi.` : `${u.name} qayta tizimga kira oladi.`,
        confirmText: block ? 'Bloklash' : 'Blokdan chiqarish', danger: block,
      });
      if (!yes) return;
      try {
        await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { blocked: block } });
        toast(block ? 'Foydalanuvchi bloklandi' : 'Blokdan chiqarildi', 'success');
        renderUsersView();
      } catch (err) { toast(err.message, 'error'); }
    }));

    rows.querySelectorAll('[data-reset]').forEach((btn) => btn.addEventListener('click', () => {
      const id = Number(btn.dataset.reset);
      const u = users.find((x) => x.id === id);
      const { root, close } = openModal({
        title: 'Parolni almashtirish',
        subtitle: `${u.name} uchun yangi parol`,
        size: 'sm',
        body: `<label class="field"><span class="field-label">Yangi parol</span><input class="input" type="password" data-pass placeholder="Kamida 6 belgi"></label>`,
        footer: `<button class="btn btn-ghost" data-cancel>Bekor</button><button class="btn btn-primary" data-save>Saqlash</button>`,
      });
      root.querySelector('[data-cancel]').addEventListener('click', close);
      root.querySelector('[data-save]').addEventListener('click', async () => {
        const password = root.querySelector('[data-pass]').value;
        if (password.length < 6) return toast('Parol kamida 6 belgi bo\'lishi kerak', 'error');
        try {
          await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { password } });
          toast('Parol yangilandi', 'success'); close();
        } catch (err) { toast(err.message, 'error'); }
      });
    }));
  }

  q('[data-q]').addEventListener('input', debounce((e) => { term = e.target.value.trim(); draw(); }, 250));
  q('[data-role]').addEventListener('change', (e) => { roleFilter = e.target.value; draw(); });
  q('[data-add]').addEventListener('click', () => {
    const { root, close } = openModal({
      title: 'Yangi foydalanuvchi',
      subtitle: 'Xodim yoki fuqaro hisobini yarating',
      size: 'md',
      body: `<div class="form-grid">
        <label class="field"><span class="field-label">To'liq ism</span><input class="input" data-name placeholder="Ism Familiya"></label>
        <label class="field"><span class="field-label">Email</span><input class="input" type="email" data-email placeholder="email@ecovision.uz"></label>
        <label class="field"><span class="field-label">Telefon</span><input class="input" data-phone placeholder="+998 90 123 45 67"></label>
        <label class="field"><span class="field-label">Rol</span><select class="input" data-role-new>${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${k === 'moderator' ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field"><span class="field-label">Hudud</span><select class="input" data-district><option value="">Tanlang</option>${state.meta.districts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select></label>
        <label class="field"><span class="field-label">Mahalla</span><input class="input" data-mahalla placeholder="Mahalla nomi"></label>
        <label class="field span2"><span class="field-label">Boshlang'ich parol</span><input class="input" type="text" data-pass placeholder="Kamida 6 belgi"></label>
      </div>`,
      footer: `<button class="btn btn-ghost" data-cancel>Bekor</button><button class="btn btn-primary" data-save>${icon('plus', 16)} Yaratish</button>`,
    });
    root.querySelector('[data-cancel]').addEventListener('click', close);
    root.querySelector('[data-save]').addEventListener('click', async () => {
      try {
        await api('/api/admin/users', {
          method: 'POST',
          body: {
            name: root.querySelector('[data-name]').value, email: root.querySelector('[data-email]').value,
            phone: root.querySelector('[data-phone]').value, role: root.querySelector('[data-role-new]').value,
            district: root.querySelector('[data-district]').value, mahalla: root.querySelector('[data-mahalla]').value,
            password: root.querySelector('[data-pass]').value,
          },
        });
        toast('Foydalanuvchi yaratildi', 'success');
        close(); renderUsersView();
      } catch (err) { toast(err.message, 'error'); }
    });
  });
  draw();
}

/* ------------------------------ CATEGORIES VIEW ---------------------------- */

export async function renderCategoriesView() {
  const view = document.getElementById('view');
  view.innerHTML = loading('Kategoriyalar yuklanmoqda…');
  let meta, data;
  try {
    [meta, data] = await Promise.all([api('/api/meta'), api('/api/reports?scope=map&limit=200')]);
  } catch (err) { view.innerHTML = errorBlock(err.message); return; }
  state.meta = meta;
  const counts = {};
  for (const r of data.reports) counts[r.category] = (counts[r.category] || 0) + 1;

  view.innerHTML = `
    <div class="page">
      <div class="section-head">
        <div><h2>Muammo kategoriyalari</h2><p>Fuqarolar xabar yuborishda tanlaydigan turlar. Nofaol kategoriyalar yangi xabarlarda ko'rinmaydi.</p></div>
        <button class="btn btn-primary" data-add>${icon('plus', 16)} Kategoriya qo'shish</button>
      </div>
      <div class="cat-admin-grid">
        ${meta.categories.map((c) => `<div class="cat-admin-card ${c.active ? '' : 'off'}">
          <div class="cac-top">
            <span class="cac-emoji" style="--cc:${c.color}">${c.emoji}</span>
            <div class="cac-copy"><strong>${esc(c.label)}</strong><code>${esc(c.key)}</code></div>
            <label class="switch-line" title="${c.active ? 'Nofaol qilish' : 'Faollashtirish'}"><input type="checkbox" data-toggle="${esc(c.key)}" ${c.active ? 'checked' : ''}><span class="switch"></span></label>
          </div>
          <div class="cac-foot">
            <span><i style="background:${c.color}"></i>${esc(c.color)}</span>
            <span>${counts[c.key] || 0} ta xabar</span>
            <span class="badge ${c.active ? 'badge-green' : 'badge-gray'}">${c.active ? 'Faol' : 'Nofaol'}</span>
          </div>
        </div>`).join('')}
      </div>
    </div>`;

  view.querySelectorAll('[data-toggle]').forEach((sw) => sw.addEventListener('change', async () => {
    const key = sw.dataset.toggle;
    try {
      const res = await api(`/api/admin/categories/${key}`, { method: 'PATCH', body: { active: sw.checked } });
      state.meta.categories = res.categories;
      toast(`"${catMeta(key).label}" ${sw.checked ? 'faollashtirildi' : 'nofaol qilindi'}`, 'success');
      renderCategoriesView();
    } catch (err) { toast(err.message, 'error'); sw.checked = !sw.checked; }
  }));

  view.querySelector('[data-add]').addEventListener('click', () => {
    const { root, close } = openModal({
      title: 'Yangi kategoriya',
      subtitle: 'Fuqarolar uchun yangi muammo turi',
      size: 'sm',
      body: `<div class="form-grid">
        <label class="field span2"><span class="field-label">Nomi</span><input class="input" data-label placeholder="Masalan: Sanoat chiqindilari"></label>
        <label class="field"><span class="field-label">Emoji</span><input class="input" data-emoji value="🏭" maxlength="4"></label>
        <label class="field"><span class="field-label">Rang</span><input class="input color-input" type="color" data-color value="#0ea5e9"></label>
      </div>`,
      footer: `<button class="btn btn-ghost" data-cancel>Bekor</button><button class="btn btn-primary" data-save>${icon('plus', 16)} Qo'shish</button>`,
    });
    root.querySelector('[data-cancel]').addEventListener('click', close);
    root.querySelector('[data-save]').addEventListener('click', async () => {
      try {
        const res = await api('/api/admin/categories', {
          method: 'POST',
          body: { label: root.querySelector('[data-label]').value, emoji: root.querySelector('[data-emoji]').value, color: root.querySelector('[data-color]').value },
        });
        state.meta.categories = res.categories;
        toast('Kategoriya qo\'shildi', 'success'); close(); renderCategoriesView();
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}
