/* EcoVision — ilova kirish nuqtasi, routing va real vaqt hodisalari */
import { state, api, toast, debounce, statusBadge, getStoredToken } from './core.js';
import {
  renderAuth, renderShell, setActiveNav, PAGE_META, navForRole,
  renderMapView, renderMineView, renderQueueView, renderReportsView,
  renderDriverView, renderAssignmentsView, renderDashboardView, renderUsersView, renderCategoriesView,
  refreshNotifications,
} from './views.js';
import { destroyMap, getUserLocation } from './map.js';

const ROLE_VIEWS = {
  user: ['map', 'mine'],
  moderator: ['queue', 'assignments', 'reports', 'map'],
  driver: ['driver'],
  admin: ['dashboard', 'users', 'categories', 'assignments', 'queue', 'reports', 'map'],
};
const DEFAULT_VIEW = { user: 'map', moderator: 'queue', driver: 'driver', admin: 'dashboard' };

const VIEWS = {
  map: renderMapView,
  mine: renderMineView,
  queue: renderQueueView,
  reports: renderReportsView,
  driver: renderDriverView,
  assignments: renderAssignmentsView,
  dashboard: renderDashboardView,
  users: renderUsersView,
  categories: renderCategoriesView,
};

let audioCtx = null;
function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { /* audio mavjud emas */ }
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });

function playBeep() {
  try {
    if (!audioCtx) unlockAudio();
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    [880, 1175].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.12, t + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.17);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t + i * 0.18);
      osc.stop(t + i * 0.18 + 0.2);
    });
  } catch { /* ignore */ }
}

function showFatal(msg) {
  document.getElementById('app').innerHTML = `<div class="fatal-screen">
    <div class="fatal-card"><span class="logo-mark">!</span><h2>Ilovani yuklab bo'lmadi</h2>
    <p>${String(msg).replace(/</g, '&lt;')}</p><button class="btn btn-primary" onclick="location.reload()">Qayta yuklash</button></div>
  </div>`;
}

/* --------------------------------- routing -------------------------------- */

function parseHash() {
  return (location.hash.replace(/^#\/?/, '').split('?')[0] || '').trim();
}

async function renderView(view) {
  destroyMap();
  state.view = view;
  window.__eco = {};
  setActiveNav(view);
  const [title, sub] = PAGE_META[view] || ['', ''];
  const t = document.querySelector('[data-page-title]');
  const s = document.querySelector('[data-page-sub]');
  if (t) t.textContent = title;
  if (s) s.textContent = sub;
  try {
    await VIEWS[view]();
  } catch (err) {
    console.error(err);
    const el = document.getElementById('view');
    if (el) el.innerHTML = `<div class="page-error">${String(err.message || err).replace(/</g, '&lt;')}</div>`;
  }
}

async function route() {
  if (!state.user) return;
  const role = state.user.role;
  const allowed = ROLE_VIEWS[role] || ROLE_VIEWS.user;
  let view = parseHash();
  if (view === 'new' && role === 'user') {
    history.replaceState(null, '', '#/map');
    await renderView('map');
    const { openReportForm } = await import('./reports.js');
    openReportForm({ onCreated: () => window.dispatchEvent(new CustomEvent('eco:refresh')) });
    return;
  }
  if (!allowed.includes(view)) {
    view = DEFAULT_VIEW[role] || 'map';
    history.replaceState(null, '', `#/${view}`);
  }
  await renderView(view);
}

/* ---------------------------- real-time (SSE) ------------------------------ */

function setDriverLive(text) {
  window.__eco?.driverSetLive?.(text);
}

function softRefresh() {
  if (!state.user) return;
  if (document.querySelector('.modal-backdrop, .drawer-backdrop')) return;
  if (['users', 'categories'].includes(state.view)) return;
  if (typeof window.__eco?.refreshMapView === 'function' && state.view === 'map') {
    window.__eco.refreshMapView();
  } else if (state.view !== 'driver') {
    renderView(state.view);
  }
  refreshNotifications();
}
const debouncedRefresh = debounce(softRefresh, 600);

function disconnectSSE() {
  if (state.sse) {
    try { state.sse.close(); } catch { /* ignore */ }
    state.sse = null;
  }
}

function connectSSE() {
  disconnectSSE();
  if (!state.user || typeof EventSource === 'undefined') return;
  const token = getStoredToken();
  const es = new EventSource(token ? `/api/events?token=${encodeURIComponent(token)}` : '/api/events');
  state.sse = es;

  es.addEventListener('ready', () => setDriverLive('Ulangan · yangi vazifalar avtomatik keladi'));
  es.onopen = () => setDriverLive('Ulangan · yangi vazifalar avtomatik keladi');
  es.onerror = () => setDriverLive('Aloqa uzildi · qayta ulanmoqda…');

  es.addEventListener('report:new', (e) => {
    let payload;
    try { payload = JSON.parse(e.data); } catch { return; }
    const report = payload.report;
    const role = state.user.role;
    if (role === 'driver') {
      if (!['approved', 'in_progress'].includes(report.status)) return;
      toast(`#${report.id} · ${report.district || ''}${report.mahalla ? ' · ' + report.mahalla : ''}`, 'warning', 'Yangi vazifa keldi!');
      playBeep();
      if (state.view === 'driver' && typeof window.__eco?.driverNewTask === 'function') {
        window.__eco.driverNewTask(report);
      } else {
        debouncedRefresh();
      }
      return;
    }
    if (['moderator', 'admin'].includes(role)) {
      toast(`#${report.id} · ${report.category_label || ''} · ${report.district || ''}`, 'info', 'Yangi xabar keldi');
      debouncedRefresh();
    }
  });

  es.addEventListener('report:update', (e) => {
    let payload;
    try { payload = JSON.parse(e.data); } catch { return; }
    const report = payload.report;
    if (report.reporter?.id === state.user.id && state.user.role === 'user') {
      toast(`#${report.id} — ${report.status_label}`, 'info', 'Xabaringiz holati yangilandi');
    }
    if (state.view === 'driver' && typeof window.__eco?.driverNewTask === 'function') {
      if (['approved', 'in_progress'].includes(report.status)) window.__eco.driverNewTask(report);
      return;
    }
    debouncedRefresh();
  });

  es.addEventListener('driver:status', (e) => {
    let payload;
    try { payload = JSON.parse(e.data); } catch { return; }
    if (payload.driver_id === state.user?.id) return;
    if (['moderator', 'admin'].includes(state.user.role)) {
      toast(`${payload.name}: ${payload.status_label}${payload.note ? ' — ' + payload.note : ''}`, payload.status === 'full' ? 'warning' : 'info', 'Haydovchi holati');
      debouncedRefresh();
    }
  });

  es.addEventListener('assignment:changed', (e) => {
    let payload;
    try { payload = JSON.parse(e.data); } catch { return; }
    const a = payload.assignment || {};
    if (['moderator', 'admin'].includes(state.user.role)) {
      debouncedRefresh();
      return;
    }
    if (state.user.role === 'driver' && a.driver_id === state.user.id) {
      toast(payload.action === 'created' ? `Yangi ko'cha biriktirildi: ${a.street}` : `Ko'cha biriktiruvi bekor qilindi: ${a.street}`, 'warning', 'Biriktirish');
      if (state.view === 'driver') renderView('driver');
      else debouncedRefresh();
    }
  });

  es.addEventListener('notification', () => {
    if (state.user.role === 'driver') return;
    refreshNotifications();
  });
}

/* -------------------------------- lifecycle ------------------------------- */

/**
 * Saytga kirganda joylashuvni so'raydi (brauzer ruxsat dialogi).
 * Topilsa — marshrut shu nuqtadan chiziladi, xaritada marker qo'yiladi.
 * Bloklamaydi: ilova yuklanishi davom etadi, natija hook orqali yetkaziladi.
 */
let locationAsked = false;
async function askLocationOnEntry() {
  if (locationAsked) return;
  locationAsked = true;
  const loc = await getUserLocation({ timeout: 60000 });
  if (!loc) return; // rad etildi / mavjud emas — marshrut xarita markazidan chiziladi
  state.userLoc = loc;
  toast('Joylashuv aniqlandi — marshrut shu nuqtadan chiziladi', 'success');
  window.__eco?.onUserLocation?.(loc);
  window.dispatchEvent(new CustomEvent('eco:location', { detail: loc }));
}

async function startApp() {
  if (!state.user) return;
  renderShell();
  window.addEventListener('hashchange', route);
  refreshNotifications();
  connectSSE();
  void askLocationOnEntry();
  await route();
  if (state.user?.role === 'driver') setDriverLive('Ulangan · yangi vazifalar avtomatik keladi');
}

async function boot() {
  try {
    const [meta, me] = await Promise.all([api('/api/meta'), api('/api/auth/me')]);
    state.meta = meta;
    state.stats = meta.stats;
    state.user = me.user;
  } catch (err) {
    showFatal(err.message);
    return;
  }
  if (state.user) await startApp();
  else {
    renderAuth();
    void askLocationOnEntry();
  }
}

window.addEventListener('eco:login', async () => {
  try {
    const meta = await api('/api/meta');
    state.meta = meta;
    state.stats = meta.stats;
  } catch { /* ignore */ }
  history.replaceState(null, '', '#/' + (DEFAULT_VIEW[state.user.role] || 'map'));
  await startApp();
});

window.addEventListener('eco:logout', async () => {
  disconnectSSE();
  destroyMap();
  state.user = null;
  state.view = null;
  history.replaceState(null, '', location.pathname);
  try {
    const meta = await api('/api/meta');
    state.meta = meta; state.stats = meta.stats;
  } catch { /* ignore */ }
  renderAuth();
});

window.addEventListener('eco:unauthorized', async () => {
  disconnectSSE();
  destroyMap();
  state.user = null;
  try {
    const meta = await api('/api/meta');
    state.meta = meta; state.stats = meta.stats;
  } catch { /* ignore */ }
  toast('Sessiya muddati tugadi. Qayta kiring.', 'warning');
  renderAuth();
});

window.addEventListener('eco:refresh', () => {
  if (state.user) renderView(state.view);
  refreshNotifications();
});

boot();
