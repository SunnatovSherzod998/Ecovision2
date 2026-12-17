/* EcoVision — xabar yuborish, batafsil ko'rish va moderatsiya */
import {
  state, api, esc, catMeta, STATUS, ROLE_LABELS, icon, fmtDate, timeAgo,
  statusBadge, ratingBadge, statusTracker, openModal, toast, confirmAction,
  fileToDataUrl, avatarColor, initials,
} from './core.js';
import { initMap, UZBEKISTAN_CENTER, flyToRegion, regionCenter, reverseGeocode, routeLink } from './map.js';

const EVENT_META = {
  created: { label: 'Xabar yuborildi', icon: 'send', color: '#2563eb' },
  approved: { label: 'Moderator tasdiqladi', icon: 'checkCircle', color: '#16a34a' },
  rejected: { label: 'Xabar rad etildi', icon: 'xCircle', color: '#dc2626' },
  duplicate: { label: 'Takroriy deb belgilandi', icon: 'flag', color: '#b45309' },
  in_progress: { label: 'Bartaraf etish boshlandi', icon: 'truck', color: '#d97706' },
  resolved: { label: 'Muammo hal qilindi', icon: 'check', color: '#0d9488' },
  reopened: { label: 'Qayta ko\'rib chiqishga qaytarildi', icon: 'refresh', color: '#2563eb' },
  rated: { label: 'Bajarilgan ish baholandi', icon: 'star', color: '#d97706' },
  user_blocked: { label: 'Foydalanuvchi bloklandi', icon: 'lock', color: '#b91c1c' },
};

export function timeline(events = []) {
  if (!events.length) return '';
  return `<div class="timeline">${events.map((e) => {
    const m = EVENT_META[e.type] || { label: e.type, icon: 'info', color: '#64748b' };
    return `<div class="tl-item">
      <span class="tl-ico" style="--tc:${m.color}">${icon(m.icon, 15)}</span>
      <div class="tl-copy">
        <strong>${esc(m.label)}</strong>
        ${e.note ? `<p>${esc(e.note)}</p>` : ''}
        <span>${e.actor ? esc(e.actor.name) + ' · ' : ''}${fmtDate(e.created_at)}</span>
      </div>
    </div>`;
  }).join('')}</div>`;
}

export function reportMiniCard(report, { onOpen = null } = {}) {
  const cat = catMeta(report.category);
  return `<article class="report-mini" data-id="${report.id}">
    <div class="rm-photo">${report.photo ? `<img src="${esc(report.photo)}" alt="">` : `<span>${cat.emoji}</span>`}</div>
    <div class="rm-body">
      <div class="rm-top"><span class="rm-cat" style="color:${cat.color}">${cat.emoji} ${esc(cat.label)}</span>${statusBadge(report.status)}</div>
      <p>${esc(report.description)}</p>
      <div class="rm-meta">${icon('mapPin', 13)} ${esc(report.district || '—')}${report.mahalla ? ' · ' + esc(report.mahalla) : ''}<span>·</span>${timeAgo(report.created_at)}${report.rating != null ? ` ${ratingBadge(report)}` : ''}</div>
    </div>
  </article>`;
}

/* ------------------------------ image lightbox ----------------------------- */

export function openImage(src) {
  openModal({
    title: 'Muammo rasmi',
    size: 'lg',
    body: `<div class="lightbox"><img src="${esc(src)}" alt="Muammo rasmi"></div>`,
  });
}

/* ------------------------------- detail drawer ----------------------------- */

export async function openReportDrawer(id, { onChanged = null } = {}) {
  const staff = state.user && ['moderator', 'admin'].includes(state.user.role);
  let report = null;

  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  backdrop.innerHTML = `<aside class="drawer" role="dialog" aria-modal="true">
    <div class="drawer-loading"><span class="spinner"></span> Yuklanmoqda…</div>
  </aside>`;
  document.body.appendChild(backdrop);
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => backdrop.classList.add('show'));

  const aside = backdrop.querySelector('.drawer');
  let miniMap = null;

  const close = () => {
    if (miniMap) { try { miniMap.remove(); } catch { /* ignore */ } miniMap = null; }
    backdrop.classList.remove('show');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => {
      backdrop.remove();
      if (!document.querySelector('.modal-backdrop.show, .drawer-backdrop.show')) document.body.classList.remove('no-scroll');
    }, 240);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });

  async function load() {
    try {
      const data = await api(`/api/reports/${id}`);
      report = data.report;
      render();
    } catch (err) {
      aside.innerHTML = `<div class="drawer-error">${icon('alert', 30)}<p>${esc(err.message)}</p>
        <button class="btn btn-ghost" data-close>Yopish</button></div>`;
      aside.querySelector('[data-close]')?.addEventListener('click', close);
    }
  }

  function render() {
    if (miniMap) { try { miniMap.remove(); } catch { /* ignore */ } miniMap = null; }
    const cat = catMeta(report.category);
    const st = STATUS[report.status] || STATUS.new;
    const isMine = report.is_mine;
    aside.innerHTML = `
      <header class="drawer-head">
        <div class="dh-title">
          <span class="dh-emoji" style="--cc:${cat.color}">${cat.emoji}</span>
          <div>
            <h2>${esc(cat.label)} <span class="muted">#${report.id}</span></h2>
            <p>${esc(report.district || 'Hudud ko\'rsatilmagan')}${report.mahalla ? ' · ' + esc(report.mahalla) : ''} · ${timeAgo(report.created_at)}</p>
          </div>
        </div>
        <div class="dh-actions">
          ${statusBadge(report.status)}
          <button class="icon-btn" data-close aria-label="Yopish">${icon('close', 20)}</button>
        </div>
      </header>
      <div class="drawer-scroll">
        <div class="detail-photo" data-photo>
          ${report.photo ? `<img src="${esc(report.photo)}" alt="Muammo rasmi"><span class="photo-zoom">${icon('eye', 16)} Kattalashtirish</span>` : `<div class="no-photo">${icon('image', 34)}<span>Rasm yuklanmagan</span></div>`}
        </div>

        <section class="detail-block">
          ${statusTracker(report.status)}
          ${report.status === 'rejected' && report.moderation_note ? `<div class="reject-note">${icon('info', 17)}<div><strong>Rad etish sababi</strong><p>${esc(report.moderation_note)}</p></div></div>` : ''}
          ${report.duplicate_of ? `<div class="reject-note amber">${icon('flag', 17)}<div><strong>Takroriy xabar</strong><p>Asl xabar: <button class="link-btn" data-open-dup="${report.duplicate_of}">#${report.duplicate_of}</button></p></div></div>` : ''}
        </section>

        ${ratingSection(report, isMine, staff)}

        <section class="detail-block">
          <h3 class="block-title">Muammo tavsifi</h3>
          <p class="detail-desc">${esc(report.description)}</p>
          <div class="detail-grid">
            <div><span>Kategoriya</span><strong>${cat.emoji} ${esc(cat.label)}</strong></div>
            <div><span>Hudud</span><strong>${esc(report.district || '—')}</strong></div>
            <div><span>Mahalla</span><strong>${esc(report.mahalla || '—')}</strong></div>
            <div><span>Manzil</span><strong>${esc(report.address || '—')}</strong></div>
            <div><span>Yuborilgan</span><strong>${fmtDate(report.created_at)}</strong></div>
            <div><span>Koordinatalar</span><strong>${report.lat.toFixed(5)}, ${report.lng.toFixed(5)}</strong></div>
            ${isMine || staff ? `<div><span>Muallif</span><strong>${esc(report.reporter.name)}</strong></div>` : ''}
            ${staff && report.reporter.phone ? `<div><span>Telefon</span><strong>${esc(report.reporter.phone)}</strong></div>` : ''}
            ${staff && report.reporter.email ? `<div><span>Email</span><strong>${esc(report.reporter.email)}</strong></div>` : ''}
          </div>
        </section>

        <section class="detail-block">
          <div class="map-mini" id="detailMap"></div>
          <div class="map-links">
            <a class="btn btn-ghost btn-sm" href="${routeLink(report)}" target="_blank" rel="noopener">${icon('route', 15)} Marshrut</a>
            <span class="muted small">${report.lat.toFixed(5)}, ${report.lng.toFixed(5)}</span>
          </div>
        </section>

        ${report.moderation_note && report.status !== 'rejected' ? `<section class="detail-block"><h3 class="block-title">Moderator izohi</h3><p class="detail-desc">${esc(report.moderation_note)}</p></section>` : ''}

        <section class="detail-block">
          <h3 class="block-title">Harakatlar tarixi</h3>
          ${timeline(report.events)}
        </section>
      </div>
      <footer class="drawer-foot" data-foot></footer>`;

    aside.querySelector('[data-close]').addEventListener('click', close);
    aside.querySelector('[data-photo]')?.addEventListener('click', () => {
      if (report.photo) openImage(report.photo);
    });
    aside.querySelector('[data-open-dup]')?.addEventListener('click', () => {
      close();
      openReportDrawer(report.duplicate_of, { onChanged });
    });

    // 5 ballik baholash (faqat muallif, faqat hal qilingan ish uchun)
    const rateBtns = aside.querySelectorAll('[data-rate]');
    if (rateBtns.length) {
      let selected = null;
      const submitBtn = aside.querySelector('[data-rate-submit]');
      rateBtns.forEach((b) => b.addEventListener('click', () => {
        selected = Number(b.dataset.rate);
        rateBtns.forEach((x) => x.classList.toggle('active', x === b));
        if (submitBtn) submitBtn.disabled = false;
      }));
      submitBtn?.addEventListener('click', async () => {
        if (!selected) return;
        submitBtn.disabled = true;
        submitBtn.classList.add('loading');
        try {
          await api(`/api/reports/${report.id}/rate`, {
            method: 'POST',
            body: { rating: selected, comment: aside.querySelector('[data-rate-comment]')?.value.trim() || '' },
          });
          toast('Rahmat! Bahoyingiz qabul qilindi', 'success');
          onChanged?.();
          await load();
        } catch (err) {
          toast(err.message, 'error');
          submitBtn.disabled = false;
          submitBtn.classList.remove('loading');
        }
      });
    }

    const mapEl = aside.querySelector('#detailMap');
    try {
      miniMap = initMap(mapEl, { center: [report.lat, report.lng], zoom: 15, zoomControl: false });
      const marker = L.marker([report.lat, report.lng]).addTo(miniMap);
      const miniAddr = (report.address || report.mahalla || '').trim();
      marker.bindPopup(`<strong>${esc(cat.label)}</strong>${miniAddr ? `<br>${esc(miniAddr.length > 70 ? miniAddr.slice(0, 70) + '…' : miniAddr)}` : ''}`, { closeButton: false });
    } catch { /* map optional */ }

    renderFoot();
  }

  function renderFoot() {
    const foot = aside.querySelector('[data-foot]');
    if (!foot) return;
    if (!staff) {
      foot.innerHTML = `<div class="foot-note">${icon('shield', 16)} Xabar holati moderatsiya natijasiga ko'ra yangilanadi</div>`;
      return;
    }
    const st = report.status;
    const btns = [];
    if (st === 'new') {
      btns.push(`<button class="btn btn-primary" data-act="approve">${icon('check', 16)} Tasdiqlash</button>`);
      btns.push(`<button class="btn btn-ghost danger-text" data-act="reject">${icon('xCircle', 16)} Rad etish</button>`);
      btns.push(`<button class="btn btn-ghost" data-act="duplicate">${icon('flag', 16)} Takroriy</button>`);
    } else if (st === 'approved') {
      btns.push(`<button class="btn btn-primary" data-act="in_progress">${icon('truck', 16)} Ishni boshlash</button>`);
      btns.push(`<button class="btn btn-ghost" data-act="resolved">${icon('checkCircle', 16)} Hal qilindi</button>`);
      btns.push(`<button class="btn btn-ghost danger-text" data-act="reject">${icon('xCircle', 16)} Rad etish</button>`);
    } else if (st === 'in_progress') {
      btns.push(`<button class="btn btn-primary" data-act="resolved">${icon('checkCircle', 16)} Hal qilindi</button>`);
      btns.push(`<button class="btn btn-ghost danger-text" data-act="reject">${icon('xCircle', 16)} Rad etish</button>`);
    } else if (st === 'rejected') {
      btns.push(`<button class="btn btn-primary" data-act="reopen">${icon('refresh', 16)} Qayta ko'rib chiqish</button>`);
    }
    foot.innerHTML = `<div class="foot-actions">${btns.join('')}</div><div class="mod-form-slot"></div>`;
    foot.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => onAction(b.dataset.act, foot)));
  }

  async function onAction(action, foot) {
    const slot = foot.querySelector('.mod-form-slot');
    if (['approve', 'in_progress', 'resolved', 'reopen'].includes(action)) {
      if (action === 'resolved') {
        const yes = await confirmAction({
          title: 'Muammo hal qilindi?',
          message: 'Xabar muallifiga "hal qilindi" bildirishnomasi yuboriladi.',
          confirmText: 'Ha, hal qilindi',
        });
        if (!yes) return;
      }
      await submitAction(action, {}, foot);
      return;
    }
    showForm(action, slot);
  }

  function showForm(action, slot) {
    const isAdmin = state.user.role === 'admin';
    const cand = '';
    if (action === 'reject') {
      slot.innerHTML = `<div class="inline-form">
        <label class="field-label">Rad etish sababi <span class="req">*</span></label>
        <textarea class="input" rows="3" data-note placeholder="Masalan: takroriy xabar, joylashuv noto'g'ri, muammo tasdiqlanmadi..."></textarea>
        <div class="inline-actions">
          <button class="btn btn-sm btn-ghost" data-cancel>Bekor</button>
          <button class="btn btn-sm btn-danger" data-submit>${icon('xCircle', 15)} Rad etish</button>
        </div>
      </div>`;
      slot.querySelector('[data-cancel]').addEventListener('click', () => { slot.innerHTML = ''; });
      slot.querySelector('[data-submit]').addEventListener('click', async () => {
        const note = slot.querySelector('[data-note]').value.trim();
        if (note.length < 3) return toast('Rad etish sababini yozing', 'error');
        await submitAction('reject', { note }, slot.closest('.drawer-foot'));
      });
    } else if (action === 'duplicate') {
      slot.innerHTML = `<div class="inline-form">
        <label class="field-label">Asl xabar ID si <span class="req">*</span></label>
        <input class="input" data-dup type="number" min="1" value="${esc(cand)}" placeholder="Masalan: 12">
        <p class="hint">${cand ? `Avtomatik tekshiruv #${esc(cand)} xabarni takroriy deb ko'rsatdi.` : 'Shu muammo haqida avval yuborilgan xabar ID sini kiriting.'}</p>
        <label class="field-label">Izoh</label>
        <textarea class="input" rows="2" data-note placeholder="Ixtiyoriy izoh..."></textarea>
        <div class="inline-actions">
          <button class="btn btn-sm btn-ghost" data-cancel>Bekor</button>
          <button class="btn btn-sm btn-primary" data-submit>${icon('flag', 15)} Takroriy deb belgilash</button>
        </div>
      </div>`;
      slot.querySelector('[data-cancel]').addEventListener('click', () => { slot.innerHTML = ''; });
      slot.querySelector('[data-submit]').addEventListener('click', async () => {
        const dup = Number(slot.querySelector('[data-dup]').value);
        const note = slot.querySelector('[data-note]').value.trim();
        if (!Number.isInteger(dup) || dup < 1) return toast('Asl xabar ID sini kiriting', 'error');
        await submitAction('duplicate', { duplicate_of: dup, note }, slot.closest('.drawer-foot'));
      });
    }
    slot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function submitAction(action, extra, foot) {
    const btn = foot.querySelector('[data-submit]') || foot.querySelector(`[data-act="${action}"]`);
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    try {
      await api(`/api/reports/${id}/moderate`, { method: 'POST', body: { action, ...extra } });
      toast('Xabar holati yangilandi', 'success');
      onChanged?.();
      await load();
    } catch (err) {
      toast(err.message, 'error');
      if (btn) { btn.disabled = false; btn.classList.remove('loading'); }
    }
  }

  await load();
}

function ratingSection(report, isMine, staff) {
  if (report.status !== 'resolved') return '';
  if (report.rating != null) {
    return `<section class="detail-block rating-block done">
      <h3 class="block-title">${icon('star', 16)} Bajarilgan ish bahosi</h3>
      <div class="rating-done">
        <div class="rating-big"><span>${report.rating}</span><small>/5</small></div>
        <div class="rating-bar"><i style="width:${report.rating * 20}%"></i></div>
      </div>
      ${report.rating_comment ? `<p class="detail-desc rating-comment">“${esc(report.rating_comment)}”</p>` : ''}
      <span class="muted small">${report.rated_at ? fmtDate(report.rated_at) + ' · ' : ''}Muallif bahosi</span>
    </section>`;
  }
  if (isMine) {
    return `<section class="detail-block rating-block">
      <h3 class="block-title">${icon('star', 16)} Ishni baholang</h3>
      <p class="detail-desc">Muammo hal qilindi. Bajartirilgan ish sifatini 1 dan 5 gacha baholang.</p>
      <div class="rate-btns">${Array.from({ length: 5 }, (_, i) => i + 1).map((n) => `<button type="button" class="rate-btn" data-rate="${n}" aria-label="${n} ball">${n}</button>`).join('')}</div>
      <textarea class="input" rows="2" data-rate-comment maxlength="500" placeholder="Izoh (ixtiyoriy): tezlik va sifat haqida yozing..."></textarea>
      <div><button class="btn btn-primary" data-rate-submit disabled>${icon('star', 15)} Baholashni yuborish</button></div>
    </section>`;
  }
  if (staff) {
    return `<section class="detail-block rating-block">
      <h3 class="block-title">${icon('star', 16)} Baho kutilmoqda</h3>
      <p class="muted small">Muallif hali bajarilgan ishni baholamagan.</p>
    </section>`;
  }
  return '';
}

/* ------------------------------- report form ------------------------------- */

export async function openReportForm({ onCreated = null } = {}) {
  const categories = state.meta.categories.filter((c) => c.active !== 0);
  const user = state.user;
  let photoData = null;
  let lat = null;
  let lng = null;
  let pickerMap = null;
  let submitting = false;
  let geoBusy = false;

  const body = `
    <div class="report-form-grid">
      <div class="report-form-main">
        <div class="form-step">
          <div class="step-head"><span class="step-num">1</span><div><strong>Muammo turi</strong><p>Qaysi ekologik muammo haqida xabar bermoqdasiz?</p></div></div>
          <div class="cat-chips" data-cats>
            ${categories.map((c) => `<button type="button" class="cat-chip" data-cat="${esc(c.key)}" style="--cc:${c.color}">
              <span>${c.emoji}</span>${esc(c.label)}</button>`).join('')}
          </div>
        </div>

        <div class="form-step">
          <div class="step-head"><span class="step-num">2</span><div><strong>Muammo rasmi</strong><p>Holatni aniq ko'rsatuvchi rasm yuklang</p></div></div>
          <label class="photo-drop" data-drop>
            <input type="file" accept="image/*" hidden data-file>
            <div class="drop-empty">
              ${icon('camera', 34)}
              <strong>Rasm yuklash uchun bosing</strong>
              <span>yoki faylni shu yerga tashlang · JPG, PNG, WEBP · 12 MB gacha</span>
            </div>
            <div class="drop-preview" hidden>
              <img alt="Yuklangan rasm">
              <button type="button" class="drop-remove" data-remove aria-label="Rasmni o'chirish">${icon('close', 16)}</button>
              <span class="drop-change">${icon('refresh', 14)} O'zgartirish</span>
            </div>
            <div class="drop-loading" hidden><span class="spinner"></span> Rasm tayyorlanmoqda…</div>
          </label>
        </div>

        <div class="form-step">
          <div class="step-head"><span class="step-num">3</span><div><strong>Tavsif</strong><p>Muammoni batafsil yozing — moderator tekshiradi</p></div></div>
          <textarea class="input textarea" rows="4" data-desc maxlength="2000"
            placeholder="Masalan: Chilonzor 9-mavze, 12-uy yonida axlat konteynerlari to'lib ketgan. Atrofga sassiq hid tarqalmoqda..."></textarea>
          <div class="char-row"><span class="hint">Kamida 10 belgi. Aniq joy va holatni yozing.</span><span class="char-count" data-count>0 / 2000</span></div>
        </div>

        <div class="form-step">
          <div class="step-head"><span class="step-num">4</span><div><strong>Joylashuv</strong><p>Xaritada muammo joyini belgilang</p></div></div>
          <div class="pick-map" data-pickmap></div>
          <div class="pick-tools">
            <button type="button" class="btn btn-sm btn-ghost" data-gps>${icon('mapPin', 15)} Mening joylashuvim</button>
            <span class="pick-hint" data-pickhint>Xaritani bosib nuqta qo'ying</span>
          </div>
          <div class="form-row three">
            <label class="field"><span class="field-label">Hudud</span>
              <select class="input" data-district>
                <option value="">Tanlang</option>
                ${state.meta.districts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
              </select>
            </label>
            <label class="field"><span class="field-label">Mahalla</span>
              <input class="input" data-mahalla placeholder="Mahalla nomi" value="${esc(user?.mahalla || '')}">
            </label>
            <label class="field"><span class="field-label">Manzil</span>
              <input class="input" data-address placeholder="Ko'cha, uy raqami">
            </label>
          </div>
        </div>

        <div class="form-step">
          <div class="step-head"><span class="step-num">5</span><div><strong>Aloqa</strong><p>Profil ma'lumotlaringiz moderator uchun</p></div></div>
          <div class="contact-card">
            <span class="avatar" style="background:${avatarColor(user?.id || 1)}">${initials(user?.name || '')}</span>
            <div><strong>${esc(user?.name || '')}</strong><span>${esc(user?.phone || 'Telefon kiritilmagan')} · ${esc(user?.email || '')}</span></div>
            <span class="badge soft">${esc(ROLE_LABELS[user?.role] || '')}</span>
          </div>
          <label class="checkline"><input type="checkbox" data-confirm> Ma'lumotlar to'g'riligini tasdiqlayman va platforma qoidalariga roziman</label>
        </div>
      </div>

      <aside class="report-form-side">
        <div class="side-card">
          <h4>${icon('mapPin', 17)} Joylashuv</h4>
          <div class="side-coords" data-coords>Nuqta tanlanmagan</div>
          <div class="side-mini-map" data-sidemap></div>
          <p class="hint">Xarita markazidagi nuqta yuboriladigan joy hisoblanadi.</p>
        </div>
        <div class="side-card tips">
          <h4>${icon('spark', 17)} Yaxshi xabar uchun</h4>
          <ul>
            <li>Rasm aniq va muammoni ko'rsatsin</li>
            <li>Joylashuvni imkon qadar aniq belgilang</li>
            <li>Tavsifda nima, qayerda va qachon sodir bo'layotganini yozing</li>
            <li>Bir muammoni bir necha marta yubormang</li>
          </ul>
        </div>
        <div class="side-card note">
          ${icon('shield', 17)}
          <p>Har bir xabar moderatsiya qilinadi. Takroriy yoki noto'g'ri xabarlar rad etiladi.</p>
        </div>
      </aside>
    </div>`;

  const { root, close } = openModal({
    title: 'Yangi ekologik xabar',
    subtitle: 'Muammoni xaritada belgilang — shahar uni ko\'radi va hal qiladi',
    size: 'xl',
    body,
    footer: `<div class="form-foot">
      <span class="foot-note">${icon('lock', 14)} Ma'lumotlaringiz faqat moderatorga ko'rinadi</span>
      <div class="foot-actions">
        <button class="btn btn-ghost" data-cancel>Bekor qilish</button>
        <button class="btn btn-primary" data-submit>${icon('send', 16)} Xabarni yuborish</button>
      </div>
    </div>`,
    onMount: (modal, closeModal) => {
      const q = (s) => modal.querySelector(s);
      const qa = (s) => modal.querySelectorAll(s);

      // category chips
      qa('[data-cat]').forEach((chip) => chip.addEventListener('click', () => {
        qa('[data-cat]').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
      }));

      // description counter
      const desc = q('[data-desc]');
      desc.addEventListener('input', () => {
        q('[data-count]').textContent = `${desc.value.length} / 2000`;
      });

      // photo
      const drop = q('[data-drop]');
      const fileInput = q('[data-file]');
      const setPhoto = async (file) => {
        if (!file) return;
        q('.drop-empty').hidden = true;
        q('.drop-preview').hidden = true;
        q('.drop-loading').hidden = false;
        try {
          photoData = await fileToDataUrl(file);
          q('.drop-preview img').src = photoData;
          q('.drop-preview').hidden = false;
        } catch (err) {
          toast(err.message, 'error');
          photoData = null;
          q('.drop-empty').hidden = false;
        } finally {
          q('.drop-loading').hidden = true;
        }
      };
      fileInput.addEventListener('change', () => setPhoto(fileInput.files[0]));
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault(); drop.classList.remove('drag');
        setPhoto(e.dataTransfer.files[0]);
      });
      q('[data-remove]').addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        photoData = null; fileInput.value = '';
        q('.drop-preview').hidden = true;
        q('.drop-empty').hidden = false;
      });

      // maps
      const mapEl = q('[data-pickmap]');
      const sideEl = q('[data-sidemap]');
      try {
        pickerMap = initMap(mapEl, {
          center: UZBEKISTAN_CENTER, zoom: 6, picker: true,
          onPick: async (la, ln) => {
            lat = la; lng = ln;
            q('[data-coords]').textContent = `${la.toFixed(5)}, ${ln.toFixed(5)}`;
            q('[data-pickhint]').textContent = 'Joylashuv belgilandi';
            q('[data-pickhint]').classList.add('ok');
            sideMap?.setView([la, ln], 15);
            sideMarker?.setLatLng([la, ln]);
            geocode(la, ln);
          },
        });
        const sideMap = L.map(sideEl, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false })
          .setView(UZBEKISTAN_CENTER, 6);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(sideMap);
        const sideMarker = L.circleMarker(UZBEKISTAN_CENTER, { radius: 7, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }).addTo(sideMap);
        modal._sideMap = sideMap;
        modal._sideMarker = sideMarker;
      } catch (err) {
        console.warn(err);
      }

      function flyToSelectedDistrict() {
        const v = q('[data-district]')?.value;
        if (!v) return;
        flyToRegion(pickerMap, v);
        const c = regionCenter(v);
        if (c) modal._sideMap?.setView(c.coords, c.zoom);
      }
      q('[data-district]')?.addEventListener('change', flyToSelectedDistrict);

      const geocode = async (la, ln) => {
        const hint = q('[data-pickhint]');
        hint.textContent = 'Manzil aniqlanmoqda…';
        const geo = await reverseGeocode(la, ln);
        if (!geo) { hint.textContent = 'Joylashuv belgilandi'; hint.classList.add('ok'); return; }
        const addr = q('[data-address]');
        const mahalla = q('[data-mahalla]');
        const district = q('[data-district]');
        if (!addr.value) addr.value = geo.address || '';
        if (!mahalla.value && geo.mahalla) mahalla.value = geo.mahalla;
        const norm = (s) => String(s || '').toLowerCase().replace(/['’`\s-]/g, '');
        const hay = norm(`${geo.district || ''} ${geo.address || ''}`);
        const found = state.meta.districts.find((d) => {
          const nd = norm(d);
          if (hay.includes(nd)) return true;
          if (d === 'Yangihayot' && hay.includes('yangihayot')) return true;
          return geo.district && norm(geo.district).includes(nd);
        });
        if (found) district.value = found;
        else {
          const strip = (s) => String(s || '').toLowerCase().replace(/['’`]/g, '');
          const oldTashkent = ['Bektemir', 'Chilonzor', 'Mirobod', "Mirzo Ulug'bek", 'Olmazor', 'Sergeli', 'Shayxontohur', 'Uchtepa', 'Yakkasaroy', 'Yangihayot', 'Yunusobod'];
          const hay2 = strip(`${geo.district || ''} ${geo.address || ''}`);
          if (oldTashkent.some((d) => hay2.includes(strip(d)))) district.value = 'Toshkent shahri';
        }
        flyToSelectedDistrict();
        hint.textContent = 'Manzil aniqlandi';
        hint.classList.add('ok');
      };

      q('[data-gps]').addEventListener('click', () => {
        if (!navigator.geolocation) return toast('Brauzer geolokatsiyani qo\'llab-quvvatlamaydi', 'error');
        if (geoBusy) return;
        geoBusy = true;
        const btn = q('[data-gps]');
        btn.disabled = true;
        navigator.geolocation.getCurrentPosition((pos) => {
          const { latitude, longitude } = pos.coords;
          pickerMap?.setView([latitude, longitude], 16);
          pickerMap?.setPick(latitude, longitude, true);
          lat = latitude; lng = longitude;
          q('[data-coords]').textContent = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
          modal._sideMap?.setView([latitude, longitude], 15);
          modal._sideMarker?.setLatLng([latitude, longitude]);
          geocode(latitude, longitude);
          geoBusy = false; btn.disabled = false;
        }, () => {
          toast('Joylashuvni aniqlab bo\'lmadi. Xaritadan qo\'lda belgilang', 'warning');
          geoBusy = false; btn.disabled = false;
        }, { enableHighAccuracy: true, timeout: 8000 });
      });

      // prefill district
      if (user?.district) q('[data-district]').value = user.district;
      flyToSelectedDistrict();

      // submit
      q('[data-submit]').addEventListener('click', async () => {
        if (submitting) return;
        const category = q('.cat-chip.active')?.dataset.cat;
        const description = desc.value.trim();
        if (!category) return toast('Muammo turini tanlang', 'error');
        if (!photoData) return toast('Muammo rasmini yuklang', 'error');
        if (description.length < 10) return toast('Tavsif kamida 10 belgidan iborat bo\'lishi kerak', 'error');
        if (lat == null || lng == null) return toast('Xaritada joylashuvni belgilang', 'error');
        if (!q('[data-confirm]').checked) return toast('Ma\'lumotlar to\'g\'riligini tasdiqlang', 'error');

        submitting = true;
        const btn = q('[data-submit]');
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner light"></span> Yuborilmoqda…`;
        try {
          const data = await api('/api/reports', {
            method: 'POST',
            body: {
              category, description, photo: photoData, lat, lng,
              district: q('[data-district]').value || null,
              mahalla: q('[data-mahalla]').value.trim() || null,
              address: q('[data-address]').value.trim() || null,
            },
          });
          state.lastReport = data.report;
          onCreated?.(data.report);
          showSuccess(modal, data.report, closeModal);
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
          btn.innerHTML = `${icon('send', 16)} Xabarni yuborish`;
          submitting = false;
        }
      });

      q('[data-cancel]').addEventListener('click', closeModal);
    },
  });

  // cleanup maps on close
  const origClose = close;
  return { root, close: () => {
    try { if (root._sideMap) root._sideMap.remove(); } catch { /* ignore */ }
    try { pickerMap?.remove(); } catch { /* ignore */ }
    origClose();
  } };
}

function showSuccess(modal, report, close) {
  const body = modal.querySelector('.modal-body');
  const foot = modal.querySelector('.modal-foot');
  const cat = catMeta(report.category);
  body.innerHTML = `<div class="success-panel">
    <div class="success-ring">${icon('check', 42)}</div>
    <h3>Xabaringiz qabul qilindi!</h3>
    <p>Xabar <strong>#${report.id}</strong> raqami bilan moderatsiya navbatiga yuborildi. Moderator tasdiqlagach, xarita va haydovchilar xaritasida chiqadi.</p>
    <div class="success-card">
      <img src="${esc(report.photo)}" alt="">
      <div>
        <span class="rm-cat" style="color:${cat.color}">${cat.emoji} ${esc(cat.label)}</span>
        <strong>${esc(report.district || '')}${report.mahalla ? ' · ' + esc(report.mahalla) : ''}</strong>
        ${statusTracker(report.status)}
      </div>
    </div>
    <div class="success-actions">
      <button class="btn btn-primary" data-mine>${icon('list', 16)} Xabarlarimni ko'rish</button>
      <button class="btn btn-ghost" data-again>${icon('plus', 16)} Yana xabar yuborish</button>
    </div>
  </div>`;
  foot.innerHTML = `<div class="form-foot"><span class="foot-note">${icon('bell', 14)} Holat o'zgarganda bildirishnoma olasiz</span>
    <div class="foot-actions"><button class="btn btn-ghost" data-close>Yopish</button></div></div>`;
  body.querySelector('[data-mine]').addEventListener('click', () => { close(); location.hash = '#/mine'; });
  body.querySelector('[data-again]').addEventListener('click', () => { close(); setTimeout(() => openReportForm({ onCreated: (r) => { state.lastReport = r; } }), 260); });
  foot.querySelector('[data-close]').addEventListener('click', close);
}
