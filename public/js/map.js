/* EcoVision — xarita bilan ishlash (Leaflet) */
import { state, esc, catMeta, STATUS, timeAgo, ratingBadge } from './core.js';

export const UZBEKISTAN_CENTER = [41.38, 64.59];

export const REGION_CENTERS = {
  "Qoraqalpog'iston Respublikasi": { coords: [43.0, 59.5], zoom: 7 },
  'Andijon viloyati': { coords: [40.78, 72.34], zoom: 9 },
  'Buxoro viloyati': { coords: [39.77, 64.43], zoom: 9 },
  "Farg'ona viloyati": { coords: [40.39, 71.78], zoom: 9 },
  'Jizzax viloyati': { coords: [40.12, 67.84], zoom: 9 },
  'Xorazm viloyati': { coords: [41.55, 60.63], zoom: 9 },
  'Namangan viloyati': { coords: [41.0, 71.67], zoom: 9 },
  'Navoiy viloyati': { coords: [40.08, 65.38], zoom: 8 },
  'Qashqadaryo viloyati': { coords: [38.86, 65.79], zoom: 9 },
  'Samarqand viloyati': { coords: [39.66, 66.97], zoom: 9 },
  'Surxondaryo viloyati': { coords: [37.22, 67.27], zoom: 9 },
  'Sirdaryo viloyati': { coords: [40.49, 68.78], zoom: 9 },
  'Toshkent viloyati': { coords: [41.24, 69.42], zoom: 9 },
  'Toshkent shahri': { coords: [41.31, 69.28], zoom: 11 },
};

export function regionCenter(name) {
  return name ? REGION_CENTERS[name] || null : null;
}

export function flyToRegion(map, name) {
  if (!map) return false;
  const c = regionCenter(name);
  if (!c) {
    map.flyTo(UZBEKISTAN_CENTER, 6, { duration: 1.2 });
    return false;
  }
  map.flyTo(c.coords, c.zoom, { duration: 1.2 });
  return true;
}

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> hissadorlari';

export function initMap(container, { center = UZBEKISTAN_CENTER, zoom = 6, picker = false, onPick = null, zoomControl = true } = {}) {
  if (!window.L) throw new Error('Xarita kutubxonasi yuklanmadi');
  const map = L.map(container, {
    center,
    zoom,
    zoomControl: false,
    attributionControl: true,
    preferCanvas: true,
  });
  if (zoomControl) L.control.zoom({ position: 'bottomright' }).addTo(map);
  const tiles = L.tileLayer(TILE_URL, {
    attribution: TILE_ATTR,
    maxZoom: 19,
    crossOrigin: true,
  }).addTo(map);

  let tileErrors = 0;
  let warned = false;
  tiles.on('tileerror', () => {
    tileErrors++;
    if (tileErrors > 6 && !warned) {
      warned = true;
      const note = document.createElement('div');
      note.className = 'map-offline';
      note.innerHTML = `<strong>Xarita yuklanmadi</strong><span>Internet aloqasini tekshiring. Xabarlar ro'yxati baribir ishlaydi.</span>`;
      container.appendChild(note);
    }
  });

  if (picker) {
    let marker = null;
    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      if (!marker) {
        marker = L.marker([lat, lng], {
          draggable: true,
          icon: pickerIcon(),
          zIndexOffset: 500,
        }).addTo(map);
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          onPick?.(p.lat, p.lng);
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
      onPick?.(lat, lng);
    });
    map.pickerMarker = () => marker;
    map.setPick = (lat, lng, focus = false) => {
      if (!marker) {
        marker = L.marker([lat, lng], { draggable: true, icon: pickerIcon(), zIndexOffset: 500 }).addTo(map);
        marker.on('dragend', () => { const p = marker.getLatLng(); onPick?.(p.lat, p.lng); });
      } else marker.setLatLng([lat, lng]);
      if (focus) map.setView([lat, lng], Math.max(map.getZoom(), 16));
    };
  }

  return map;
}

function pickerIcon() {
  return L.divIcon({
    className: 'picker-marker-wrap',
    html: `<div class="picker-marker"><span></span></div>`,
    iconSize: [34, 44],
    iconAnchor: [17, 42],
  });
}

export function markerIcon(report) {
  const cat = catMeta(report.category);
  const st = STATUS[report.status] || STATUS.new;
  return L.divIcon({
    className: 'eco-marker-wrap',
    html: `<div class="eco-pin ${report.is_mine ? 'is-mine' : ''}" style="--c:${cat.color}">
      <div class="eco-pin-body"><span>${cat.emoji}</span></div>
      <i class="eco-pin-status" style="background:${st.dot}"></i>
    </div>`,
    iconSize: [42, 52],
    iconAnchor: [21, 50],
    popupAnchor: [0, -46],
  });
}

export function popupHtml(report, { showOpen = true } = {}) {
  const cat = catMeta(report.category);
  const st = STATUS[report.status] || STATUS.new;
  return `<div class="map-popup">
    ${report.photo ? `<img class="mp-photo" src="${esc(report.photo)}" alt="">` : ''}
    <div class="mp-body">
      <div class="mp-cat" style="color:${cat.color}">${cat.emoji} ${esc(cat.label)}</div>
      <p class="mp-desc">${esc(report.description.length > 110 ? report.description.slice(0, 110) + '…' : report.description)}</p>
      <div class="mp-meta">
        <span class="badge status-badge" style="--sc:${st.color};--sb:${st.bg}"><i style="background:${st.dot}"></i>${esc(st.label)}</span>
        <span class="mp-time">${timeAgo(report.created_at)}</span>
        ${ratingBadge(report)}
      </div>
      <div class="mp-addr">${esc(report.district || '')}${report.mahalla ? ' · ' + esc(report.mahalla) : ''}</div>
      ${showOpen ? `<button class="btn btn-sm btn-primary mp-open" data-open="${report.id}">Batafsil ko'rish</button>` : ''}
    </div>
  </div>`;
}

export function renderMarkers(map, reports, { onSelect = null, onOpen = null, popup = true } = {}) {
  if (!map) return;
  if (map._ecoLayer) map.removeLayer(map._ecoLayer);
  const layer = L.layerGroup().addTo(map);
  map._ecoLayer = layer;
  const bounds = [];
  for (const report of reports) {
    const marker = L.marker([report.lat, report.lng], { icon: markerIcon(report), riseOnHover: true });
    if (popup) {
      marker.bindPopup(popupHtml(report), { closeButton: true, maxWidth: 300, minWidth: 240, offset: [0, -2] });
      marker.on('popupopen', (e) => {
        const btn = e.popup.getElement()?.querySelector('[data-open]');
        btn?.addEventListener('click', () => onOpen?.(report));
      });
    }
    marker.on('click', () => onSelect?.(report));
    marker.addTo(layer);
    bounds.push([report.lat, report.lng]);
  }
  map._ecoMarkers = reports;
  if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
  else if (bounds.length === 1) map.setView(bounds[0], 14);
  return layer;
}

export function focusReport(map, report) {
  if (!map) return;
  map.flyTo([report.lat, report.lng], Math.max(map.getZoom(), 15), { duration: 0.6 });
  setTimeout(() => {
    const markers = map._ecoLayer?.getLayers?.() || [];
    for (const m of markers) {
      const ll = m.getLatLng();
      if (Math.abs(ll.lat - report.lat) < 1e-7 && Math.abs(ll.lng - report.lng) < 1e-7) {
        m.openPopup();
        break;
      }
    }
  }, 650);
}

/* ------------------------------- marshrut ---------------------------------- */

let cachedUserLoc = null;
let userLocFailed = false;

function haversineMeters(a, b) {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(meters) {
  if (meters == null || !Number.isFinite(meters)) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km >= 10 ? Math.round(km) : km.toFixed(1).replace(/\.0$/, '')} km`;
}

export function formatDuration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '';
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} soat ${m} min` : `${h} soat`;
}

let userLocPromise = null;

/** Keshlangan joylashuv (so'rovsiz). Yo'q bo'lsa null. */
export function peekUserLocation() {
  return cachedUserLoc;
}

/**
 * Foydalanuvchi joylashuvi (keshlanadi, parallel so'rovlar bitta promise'ni bo'lishadi).
 * Brauzer ruxsat dialogini chiqaradi. Xato/rad bo'lsa null qaytaradi.
 * @param {{force?: boolean, timeout?: number}} opts force — rad etilgandan keyin ham qayta so'rash
 */
export function getUserLocation({ force = false, timeout = 4000 } = {}) {
  if (cachedUserLoc) return Promise.resolve(cachedUserLoc);
  if (force) userLocFailed = false;
  if (userLocFailed || !navigator.geolocation) return Promise.resolve(null);
  if (userLocPromise) return userLocPromise;
  userLocPromise = new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout,
      maximumAge: 60000,
    });
  }).then((pos) => {
    cachedUserLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    userLocPromise = null;
    return cachedUserLoc;
  }).catch(() => {
    userLocFailed = true;
    userLocPromise = null;
    return null;
  });
  return userLocPromise;
}

/** Xaritaga foydalanuvchi joylashuvi markerini chizadi (alohida qatlamda). */
export function drawUserLocationMarker(map, loc) {
  if (!map || !loc || !window.L) return null;
  if (!map._ecoUserLayer) map._ecoUserLayer = L.layerGroup().addTo(map);
  map._ecoUserLayer.clearLayers();
  const marker = L.marker([loc.lat, loc.lng], {
    icon: L.divIcon({
      className: 'route-start-wrap',
      html: '<div class="route-start"><span></span></div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    }),
    zIndexOffset: 700,
  }).addTo(map._ecoUserLayer);
  marker.bindPopup('<strong>Siz shu yerdasiz</strong>', { closeButton: false });
  return marker;
}

export function clearRoute(map) {
  if (!map) return;
  if (map._ecoNav) {
    try { map._ecoNav.destroy(); } catch { /* ignore */ }
    map._ecoNav = null;
  }
  map._ecoRouteBounds = null;
  if (!map._ecoRouteLayer) return;
  try { map.removeLayer(map._ecoRouteLayer); } catch { /* ignore */ }
  map._ecoRouteLayer = null;
}

export function openReportPopup(map, report) {
  if (!map || !report) return false;
  const markers = map._ecoLayer?.getLayers?.() || [];
  for (const m of markers) {
    const ll = m.getLatLng?.();
    if (ll && Math.abs(ll.lat - report.lat) < 1e-7 && Math.abs(ll.lng - report.lng) < 1e-7) {
      m.openPopup();
      return true;
    }
  }
  return false;
}

function calcBearing(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLng = toRad(b[1] - a[1]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function lerpAngle(from, to, t) {
  const diff = ((to - from + 540) % 360) - 180;
  return (from + diff * t + 360) % 360;
}

function maneuverInfo(step) {
  const m = step?.maneuver || {};
  const type = m.type || '';
  const mod = m.modifier || '';
  const street = (step?.name || '').trim();
  const suffix = street ? ` · ${street}` : '';

  if (type === 'arrive') return { arrow: 'flag', text: 'Manzilga yetib keldingiz' };
  if (type === 'depart') return { arrow: 'straight', text: street ? `${street} bo'ylab yuring` : 'Harakatni boshlang' };
  if (type === 'roundabout' || type === 'rotary') return { arrow: 'roundabout', text: `Aylanma yo'ldan o'ting${suffix}` };

  if (mod === 'sharp left' || mod === 'left') return { arrow: 'left', text: `Chapga buriling${suffix}` };
  if (mod === 'slight left') return { arrow: 'slightLeft', text: `Chapga og'ing${suffix}` };
  if (mod === 'sharp right' || mod === 'right') return { arrow: 'right', text: `O'ngga buriling${suffix}` };
  if (mod === 'slight right') return { arrow: 'slightRight', text: `O'ngga og'ing${suffix}` };
  if (mod === 'uturn') return { arrow: 'uturn', text: `Orqaga qayriling${suffix}` };
  return { arrow: 'straight', text: `To'g'riga yuring${suffix}` };
}

export function navArrowSvg(kind = 'straight') {
  const paths = {
    straight: '<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>',
    left: '<path d="M18 19v-6a4 4 0 0 0-4-4H6"/><path d="m10 5-4 4 4 4"/>',
    slightLeft: '<path d="M15 19v-5.5L8 6.5"/><path d="M8 12V6.5h5.5"/>',
    right: '<path d="M6 19v-6a4 4 0 0 1 4-4h8"/><path d="m14 5 4 4-4 4"/>',
    slightRight: '<path d="M9 19v-5.5L16 6.5"/><path d="M16 12V6.5h-5.5"/>',
    uturn: '<path d="M17 19V9a4 4 0 0 0-8 0v8"/><path d="m5 13 4 4 4-4"/>',
    roundabout: '<circle cx="12" cy="10" r="4"/><path d="M12 20v-6"/><path d="M16 10h4"/><path d="m18 7 2 3-2 3"/>',
    flag: '<path d="M4 21V4c0-1 1-2 2-2h10l-2 5 2 5H6"/>',
  };
  return `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind] || paths.straight}</svg>`;
}

function buildNavController(map, { latlngs, distance, duration, mode, steps, passedLine, remainLine, carMarker }) {
  const cum = [0];
  for (let i = 1; i < latlngs.length; i++) {
    const d = haversineMeters(
      { lat: latlngs[i - 1][0], lng: latlngs[i - 1][1] },
      { lat: latlngs[i][0], lng: latlngs[i][1] },
    );
    cum.push(cum[i - 1] + d);
  }
  const totalGeo = cum[cum.length - 1] || 1;
  const totalDist = typeof distance === 'number' && distance > 0 ? distance : totalGeo;
  const totalDur = typeof duration === 'number' && duration > 0 ? duration : totalDist / 8.33;

  // Map OSRM steps onto cumulative polyline distances
  const navSteps = [];
  if (Array.isArray(steps) && steps.length) {
    let cursor = 0;
    for (const s of steps) {
      const loc = s?.maneuver?.location;
      if (Array.isArray(loc) && loc.length === 2) {
        let bestIdx = cursor;
        let bestD = Infinity;
        for (let i = cursor; i < latlngs.length; i++) {
          const dLat = latlngs[i][0] - loc[1];
          const dLng = latlngs[i][1] - loc[0];
          const dd = dLat * dLat + dLng * dLng;
          if (dd < bestD) { bestD = dd; bestIdx = i; }
        }
        cursor = bestIdx;
        const info = maneuverInfo(s);
        navSteps.push({
          distAlong: cum[bestIdx],
          arrow: info.arrow,
          text: info.text,
        });
      }
    }
  }
  if (!navSteps.length) {
    navSteps.push({ distAlong: 0, arrow: 'straight', text: 'Belgilangan nuqta tomon harakatlaning' });
    navSteps.push({ distAlong: totalGeo, arrow: 'flag', text: 'Manzilga yetib keldingiz' });
  }

  let traveled = 0;
  let playing = false;
  let follow = false;
  let speed = 1;
  let liveGps = false;
  let gpsWatchId = null;
  let rafId = null;
  let lastTs = 0;
  let lastUiTs = 0;
  let currentAngle = latlngs.length > 1 ? calcBearing(latlngs[0], latlngs[1]) : 0;
  let listeners = new Set();
  let destroyed = false;

  const baseSpeedMps = Math.max(16, Math.min(95, totalGeo / 20));

  function pointAt(dist) {
    const clamped = Math.max(0, Math.min(totalGeo, dist));
    if (latlngs.length < 2) return { pos: latlngs[0], idx: 0, bearing: currentAngle };
    let idx = 0;
    while (idx < cum.length - 2 && cum[idx + 1] < clamped) idx++;
    const segStart = cum[idx];
    const segEnd = cum[idx + 1];
    const segLen = Math.max(0.001, segEnd - segStart);
    const t = Math.max(0, Math.min(1, (clamped - segStart) / segLen));
    const p1 = latlngs[idx];
    const p2 = latlngs[idx + 1];
    const pos = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
    // Look ahead slightly for smoother bearing across short OSRM vertices
    let lookIdx = idx + 1;
    while (lookIdx < latlngs.length - 1 && cum[lookIdx] - clamped < 18) lookIdx++;
    const bearing = calcBearing(pos, latlngs[lookIdx]);
    return { pos, idx, bearing };
  }

  function snapshot() {
    const ratio = totalGeo > 0 ? Math.max(0, Math.min(1, traveled / totalGeo)) : 1;
    const remainDist = Math.max(0, Math.round(totalDist * (1 - ratio)));
    const remainDur = Math.max(0, Math.round(totalDur * (1 - ratio)));
    let step = navSteps[0];
    let nextStep = navSteps[navSteps.length - 1];
    for (let i = 0; i < navSteps.length; i++) {
      if (navSteps[i].distAlong <= traveled + 12) step = navSteps[i];
      if (navSteps[i].distAlong > traveled + 12) { nextStep = navSteps[i]; break; }
    }
    const distToNext = Math.max(0, Math.round(((nextStep.distAlong - traveled) / totalGeo) * totalDist));
    const arrived = ratio >= 0.998;
    const activeDisplay = arrived
      ? { arrow: 'flag', text: 'Manzilga yetib keldingiz!' }
      : (distToNext > 0 && distToNext <= 250 && nextStep ? nextStep : step);
    return {
      playing,
      follow,
      speed,
      liveGps,
      arrived,
      mode,
      progress: Math.round(ratio * 100),
      remainDist,
      remainDur,
      distToNext: arrived ? 0 : distToNext,
      arrow: activeDisplay.arrow,
      instruction: activeDisplay.text,
    };
  }

  function emit() {
    const snap = snapshot();
    listeners.forEach((fn) => { try { fn(snap); } catch { /* ignore */ } });
  }

  function renderAt(dist, { snapAngle = false } = {}) {
    if (destroyed) return;
    const { pos, idx, bearing } = pointAt(dist);
    currentAngle = snapAngle ? bearing : lerpAngle(currentAngle, bearing, 0.22);
    carMarker.setLatLng(pos);
    const arrowEl = carMarker.getElement()?.querySelector('.nav-car-arrow');
    if (arrowEl) arrowEl.style.transform = `rotate(${currentAngle.toFixed(1)}deg)`;

    const passedPts = latlngs.slice(0, idx + 1);
    passedPts.push(pos);
    passedLine.setLatLngs(passedPts);

    const remainPts = [pos, ...latlngs.slice(idx + 1)];
    remainLine.setLatLngs(remainPts);

    if (follow) {
      map.panTo(pos, { animate: false });
    }
  }

  function tick(ts) {
    if (destroyed || !playing || liveGps) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    traveled = Math.min(totalGeo, traveled + baseSpeedMps * speed * dt);
    renderAt(traveled);

    if (ts - lastUiTs > 90 || traveled >= totalGeo) {
      lastUiTs = ts;
      emit();
    }

    if (traveled >= totalGeo) {
      playing = false;
      emit();
      return;
    }
    rafId = requestAnimationFrame(tick);
  }

  const onDragStart = () => {
    if (follow) {
      follow = false;
      emit();
    }
  };
  map.on('dragstart', onDragStart);

  function stopGps() {
    if (gpsWatchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
    }
    liveGps = false;
  }

  const ctrl = {
    onUpdate(fn) {
      listeners.add(fn);
      fn(snapshot());
      return () => listeners.delete(fn);
    },
    getState: snapshot,
    play({ restartIfDone = true } = {}) {
      if (destroyed) return;
      stopGps();
      if (restartIfDone && traveled >= totalGeo * 0.995) {
        traveled = 0;
        renderAt(0, { snapAngle: true });
      }
      playing = true;
      lastTs = 0;
      if (follow && map.getZoom() < 16) {
        const { pos } = pointAt(traveled);
        map.setView(pos, 16, { animate: true });
      }
      emit();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    },
    pause() {
      playing = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      emit();
    },
    togglePlay() {
      if (playing) ctrl.pause();
      else ctrl.play();
    },
    restart() {
      traveled = 0;
      renderAt(0, { snapAngle: true });
      ctrl.play({ restartIfDone: false });
    },
    setFollow(val) {
      follow = !!val;
      if (follow) {
        const { pos } = pointAt(traveled);
        map.setView(pos, Math.max(map.getZoom(), 16), { animate: true });
      } else if (map._ecoRouteBounds?.isValid?.()) {
        map.fitBounds(map._ecoRouteBounds, { padding: [52, 52], maxZoom: 16 });
      }
      emit();
    },
    toggleFollow() { ctrl.setFollow(!follow); },
    cycleSpeed() {
      speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
      emit();
    },
    toggleLiveGps() {
      if (liveGps) {
        stopGps();
        emit();
        return;
      }
      if (!navigator.geolocation) return;
      ctrl.pause();
      liveGps = true;
      follow = true;
      emit();
      gpsWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (destroyed || !liveGps) return;
          const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          state.userLoc = loc;
          drawUserLocationMarker(map, loc);
          // Project real GPS onto closest point on route
          let bestIdx = 0;
          let bestD = Infinity;
          for (let i = 0; i < latlngs.length; i++) {
            const dLat = latlngs[i][0] - loc.lat;
            const dLng = latlngs[i][1] - loc.lng;
            const dd = dLat * dLat + dLng * dLng;
            if (dd < bestD) { bestD = dd; bestIdx = i; }
          }
          traveled = cum[bestIdx];
          if (typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)) {
            currentAngle = pos.coords.heading;
          }
          carMarker.setLatLng([loc.lat, loc.lng]);
          const arrowEl = carMarker.getElement()?.querySelector('.nav-car-arrow');
          if (arrowEl) arrowEl.style.transform = `rotate(${currentAngle.toFixed(1)}deg)`;
          const passedPts = latlngs.slice(0, bestIdx + 1);
          passedPts.push([loc.lat, loc.lng]);
          passedLine.setLatLngs(passedPts);
          remainLine.setLatLngs([[loc.lat, loc.lng], ...latlngs.slice(bestIdx + 1)]);
          if (follow) map.setView([loc.lat, loc.lng], Math.max(map.getZoom(), 16), { animate: true });
          emit();
        },
        () => {
          stopGps();
          emit();
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
      );
    },
    destroy() {
      destroyed = true;
      playing = false;
      stopGps();
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      map.off('dragstart', onDragStart);
      listeners.clear();
    },
  };

  renderAt(0, { snapAngle: true });
  return ctrl;
}

/**
 * Tanlangan muammoga marshrut chizadi: foydalanuvchi joylashuvidan (bo'lmasa
 * xarita markazidan) muammo nuqtasigacha OSRM yo'li, iloji bo'lmasa to'g'ri chiziq.
 * Yandex Kartaga o'xshash harakatlanuvchi mashina va navigatsiya kontrollerini qaytaradi.
 */
export async function drawRoute(map, report, { from = null } = {}) {
  if (!map || !window.L || !report) return null;
  clearRoute(map);
  const to = { lat: report.lat, lng: report.lng };
  let fromLoc = from ? { lat: from.lat, lng: from.lng } : null;
  let fromSource = from ? 'geo' : null;
  if (!fromLoc) {
    const geo = await getUserLocation();
    if (geo) {
      fromLoc = geo;
      fromSource = 'geo';
    } else {
      const c = map.getCenter();
      fromLoc = { lat: c.lat, lng: c.lng };
      fromSource = 'center';
    }
  }

  let latlngs = null;
  let distance = null;
  let duration = null;
  let steps = [];
  let mode = 'driving';
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLoc.lng},${fromLoc.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const route = data?.routes?.[0];
      const coords = route?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length > 1) {
        latlngs = coords.map(([lng, lat]) => [lat, lng]);
        distance = route.distance;
        duration = route.duration;
        steps = route.legs?.[0]?.steps || [];
      }
    }
  } catch { /* quyida to'g'ri chiziq zaxirasi */ }

  if (!latlngs) {
    latlngs = [[fromLoc.lat, fromLoc.lng], [to.lat, to.lng]];
    distance = haversineMeters(fromLoc, to);
    duration = distance / 8.33;
    mode = 'straight';
  }

  const group = L.layerGroup();
  L.polyline(latlngs, { color: '#ffffff', weight: 9, opacity: 0.85, lineCap: 'round', lineJoin: 'round' }).addTo(group);
  const passedLine = L.polyline([latlngs[0]], {
    color: '#94a3b8', weight: 5, opacity: 0.75, lineCap: 'round', lineJoin: 'round',
  }).addTo(group);
  const remainLine = L.polyline(latlngs, {
    color: '#2563eb', weight: 5.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round',
    ...(mode === 'straight' ? { dashArray: '3 8' } : {}),
  }).addTo(group);

  const start = L.marker([fromLoc.lat, fromLoc.lng], {
    icon: L.divIcon({
      className: 'route-start-wrap',
      html: '<div class="route-start"><span></span></div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    }),
    zIndexOffset: 600,
  }).addTo(group);
  start.bindPopup(
    fromSource === 'geo'
      ? '<strong>Siz shu yerdasiz</strong>'
      : '<strong>Boshlang‘ich nuqta</strong><br>Marshrut xarita markazidan chizildi',
    { closeButton: false },
  );

  const carMarker = L.marker(latlngs[0], {
    icon: L.divIcon({
      className: 'nav-car-wrap',
      html: `<div class="nav-car">
        <span class="nav-car-halo"></span>
        <div class="nav-car-arrow">
          <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
            <circle cx="20" cy="20" r="17" fill="#ffffff" stroke="#1d4ed8" stroke-width="2.5"/>
            <path d="M20 7 30 29 20 24.5 10 29Z" fill="#2563eb" stroke="#1e40af" stroke-width="1.4" stroke-linejoin="round"/>
          </svg>
        </div>
      </div>`,
      iconSize: [42, 42],
      iconAnchor: [21, 21],
    }),
    zIndexOffset: 950,
    interactive: false,
  }).addTo(group);

  group.addTo(map);
  map._ecoRouteLayer = group;

  try {
    const bounds = L.latLngBounds(latlngs);
    if (bounds.isValid() && latlngs.length > 1) {
      map._ecoRouteBounds = bounds;
      const d = typeof distance === 'number' ? distance : 0;
      if (d < 30) map.setView([to.lat, to.lng], Math.max(map.getZoom(), 15));
      else map.fitBounds(bounds, { padding: [52, 52], maxZoom: 16 });
    }
  } catch { /* ignore */ }

  const controller = buildNavController(map, {
    latlngs, distance, duration, mode, steps, passedLine, remainLine, carMarker,
  });
  map._ecoNav = controller;

  return { from: fromLoc, fromSource, to, distance, duration, mode, controller };
}

export function setupMapFullscreen(container, getMap, onToggle = null) {
  if (!container) return { toggle: () => {}, isFullscreen: () => false, sync: () => {} };
  let active = false;

  const syncButtons = () => {
    container.querySelectorAll('[data-map-fs], [data-route-fs], [data-sheet-fs]').forEach((btn) => {
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      const label = active ? 'Kichraytirish' : "To'liq ekran";
      btn.title = label;
      const txt = btn.querySelector('[data-fs-text]');
      if (txt) txt.textContent = label;
      const ico = btn.querySelector('.ico');
      if (ico) {
        ico.innerHTML = active
          ? '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>'
          : '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>';
      }
    });
  };

  const apply = (next) => {
    active = !!next;
    container.classList.toggle('is-fullscreen', active);
    if (active) document.body.classList.add('no-scroll');
    else if (!document.querySelector('.modal-backdrop.show, .drawer-backdrop.show')) {
      document.body.classList.remove('no-scroll');
    }
    syncButtons();
    onToggle?.(active);
    const map = typeof getMap === 'function' ? getMap() : null;
    if (map) {
      setTimeout(() => {
        try {
          map.invalidateSize({ animate: false });
          if (!map._ecoNav?.getState?.().follow && map._ecoRouteBounds?.isValid?.()) {
            map.fitBounds(map._ecoRouteBounds, { padding: [52, 52], maxZoom: 16 });
          }
        } catch { /* ignore */ }
      }, 60);
    }
  };

  const onKey = (e) => {
    if (e.key === 'Escape' && active && !document.querySelector('.modal-backdrop.show, .drawer-backdrop.show')) {
      apply(false);
    }
  };
  document.addEventListener('keydown', onKey);
  container._ecoFsCleanup = () => document.removeEventListener('keydown', onKey);

  return {
    toggle: (force) => apply(typeof force === 'boolean' ? force : !active),
    isFullscreen: () => active,
    sync: syncButtons,
  };
}

export function destroyMap() {
  document.querySelectorAll('.is-fullscreen').forEach((el) => {
    el.classList.remove('is-fullscreen');
    el._ecoFsCleanup?.();
  });
  if (!document.querySelector('.modal-backdrop.show, .drawer-backdrop.show')) {
    document.body.classList.remove('no-scroll');
  }
  if (state.map) {
    clearRoute(state.map);
    try { state.map.remove(); } catch { /* ignore */ }
    state.map = null;
  }
}

export async function reverseGeocode(lat, lng) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=uz`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json();
    const a = data.address || {};
    const district = a.city_district || a.suburb || a.county || a.state_district || a.borough || '';
    const mahalla = a.neighbourhood || a.quarter || a.residential || a.hamlet || '';
    return {
      address: data.display_name || '',
      district: String(district).replace(/\s*(tumani|district)$/i, '').trim(),
      mahalla: String(mahalla).replace(/\s*(mahallasi|MFY)$/i, '').trim(),
    };
  } catch {
    return null;
  }
}

export function routeLink(report) {
  return `https://www.google.com/maps/dir/?api=1&destination=${report.lat},${report.lng}`;
}

export function openStreetLink(report) {
  return `https://www.openstreetmap.org/?mlat=${report.lat}&mlon=${report.lng}#map=17/${report.lat}/${report.lng}`;
}
