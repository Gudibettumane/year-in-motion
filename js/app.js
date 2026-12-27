import { parseTimelineFile, geocodeYearLabels, haversineKm } from './timelineParser.js';
import { getDemoYears } from './demoData.js';
import { TileManager } from './tileManager.js';
import { ReelRenderer } from './reelRenderer.js';
import { exportReelVideo, hasWebCodecs } from './videoExporter.js';

const $ = (id) => document.getElementById(id);

const views = {
  upload: $('view-upload'),
  manual: $('view-manual'),
  year: $('view-year'),
  trips: $('view-trips'),
  render: $('view-render'),
  done: $('view-done'),
};

function showView(name) {
  for (const [k, el] of Object.entries(views)) {
    el.classList.toggle('active', k === name);
  }
}

function setUploadStatus(msg, isError = false) {
  const el = $('upload-status');
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    el.classList.remove('error');
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  el.classList.toggle('error', isError);
}

function fmtEta(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return `~${Math.ceil(sec)}s left`;
  const m = Math.floor(sec / 60);
  const s = Math.ceil(sec % 60);
  return `~${m}m ${s}s left`;
}

// App state (explicitly cleared on reset / clear)
let yearsData = [];
let selectedYearIdx = 0;
let selectedTheme = 'classic';
let selectedDuration = 60;
let activeAbort = null;
let currentBlobUrl = null;
const tileManager = new TileManager();

function revokeResultUrl() {
  if (currentBlobUrl) {
    const vid = $('result-video');
    vid.pause();
    vid.removeAttribute('src');
    vid.load();
    URL.revokeObjectURL(currentBlobUrl);
    currentBlobUrl = null;
  }
}

function clearAllData() {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  revokeResultUrl();
  tileManager.clear();
  yearsData = [];
  selectedYearIdx = 0;
  $('file-input').value = '';
  $('year-grid').innerHTML = '';
  setUploadStatus('');
  if (typeof closeExtraTripForm === 'function') closeExtraTripForm();
  showView('upload');
}

function renderYearCards() {
  const grid = $('year-grid');
  grid.innerHTML = '';
  yearsData.forEach((yd, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'year-card' + (idx === selectedYearIdx ? ' selected' : '');
    const yrDiv = document.createElement('div');
    yrDiv.className = 'yc-year';
    yrDiv.textContent = yd.year;
    const metaDiv = document.createElement('div');
    metaDiv.className = 'yc-meta';
    metaDiv.append(
      document.createTextNode(`${yd.outstationTrips} trip${yd.outstationTrips === 1 ? '' : 's'} · ${yd.outstationKm.toLocaleString('en-US')} km`),
      document.createElement('br'),
      document.createTextNode(`${yd.outstationDays} travel day${yd.outstationDays === 1 ? '' : 's'}`)
    );
    btn.append(yrDiv, metaDiv);
    btn.addEventListener('click', () => {
      selectedYearIdx = idx;
      for (const el of grid.children) el.classList.remove('selected');
      btn.classList.add('selected');
    });
    grid.appendChild(btn);
  });

  const codecNote = $('codec-note');
  if (!hasWebCodecs()) {
    codecNote.textContent =
      'Note: Your browser does not support WebCodecs H.264 MP4 encoding — it will export a WebM video instead. Chrome or Edge gives crisp native MP4.';
    codecNote.classList.remove('hidden');
  } else {
    codecNote.classList.add('hidden');
  }
}

async function handleFile(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
    setUploadStatus('Please choose a Google Timeline .json file.', true);
    return;
  }

  try {
    setUploadStatus(`Reading ${file.name} (${(file.size / 1048576).toFixed(1)} MB) locally…`);
    // Yield once so status paints immediately before synchronous JSON.parse on huge files
    await new Promise((r) => setTimeout(r, 30));

    let rawText = await file.text();
    const parsed = parseTimelineFile(rawText);
    // Explicitly drop rawText reference immediately after parsing
    rawText = null;
    $('file-input').value = '';

    yearsData = parsed;
    selectedYearIdx = 0; // Most recent year pre-selected
    const totalTrips = yearsData.reduce((s, y) => s + y.outstationTrips, 0);
    $('wiped-text').textContent = `Raw timeline wiped from memory — ${totalTrips} anonymized trip${totalTrips === 1 ? '' : 's'} ready across ${yearsData.length} year${yearsData.length === 1 ? '' : 's'}.`;
    renderYearCards();
    setUploadStatus('');
    showView('year');
  } catch (err) {
    console.error(err);
    setUploadStatus(err?.message || 'Could not parse this Timeline JSON file.', true);
  }
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDateShort(d0, d1) {
  const a = new Date(d0 + 'T00:00:00Z');
  const b = new Date(d1 + 'T00:00:00Z');
  const am = SHORT_MONTHS[a.getUTCMonth()];
  const ad = a.getUTCDate();
  const bm = SHORT_MONTHS[b.getUTCMonth()];
  const bd = b.getUTCDate();
  if (d0 === d1) return `${am} ${ad}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${am} ${ad}–${bd}`;
  return `${am} ${ad}–${bm} ${bd}`;
}

function updateTripsSummary(yd) {
  const includedCount = yd.trips.filter((t) => !t.excluded).length;
  const hiddenCount = yd.trips.length - includedCount;
  const unmappedCount = yd.trips.filter((t) => !t.excluded && !t.city).length;

  let seq = 0;
  document.querySelectorAll('#trip-list .trip-row').forEach((row, i) => {
    const tr = yd.trips[i];
    if (!tr) return;
    const isHidden = Boolean(tr.excluded);
    row.classList.toggle('excluded', isHidden);
    const numEl = row.querySelector('.trip-num');
    if (numEl) {
      if (isHidden) {
        numEl.textContent = '—';
      } else {
        seq++;
        numEl.textContent = String(seq).padStart(2, '0');
      }
    }
    const nameInp = row.querySelector('.trip-name-input');
    if (nameInp) nameInp.disabled = isHidden;
    const modeSel = row.querySelector('.trip-mode-select');
    if (modeSel) modeSel.disabled = isHidden;
    row.querySelectorAll('.sec-input').forEach((si) => {
      si.disabled = isHidden;
    });
  });

  const subParts = [];
  if (hiddenCount > 0) {
    subParts.push(`${includedCount} of ${yd.trips.length} trip${yd.trips.length === 1 ? '' : 's'} included (${hiddenCount} hidden from reel & heatmap).`);
  } else {
    subParts.push('Auto-filled from OpenStreetMap. Rename, uncheck to skip, or add missing trips before rendering.');
  }
  if (unmappedCount > 0) {
    subParts.push(`${unmappedCount} unmapped (highlighted) — type a name or leave blank.`);
  }
  $('trips-sub').textContent = subParts.join(' ');

  const genBtn = $('btn-generate');
  const genErr = $('trips-gen-error');
  if (includedCount === 0) {
    genBtn.disabled = true;
    genErr.textContent = 'Keep at least one trip checked (or add a missing trip) to generate your reel.';
    genErr.classList.remove('hidden');
  } else {
    genBtn.disabled = false;
    genErr.textContent = '';
    genErr.classList.add('hidden');
  }
}

function buildRenderYearData(yd) {
  const includedRaw = yd.trips.filter((t) => !t.excluded);
  const trips = includedRaw.map((t, i) => ({ ...t, id: i + 1 }));
  const excludedJsonKm = yd.trips
    .filter((t) => !t._added && t.excluded)
    .reduce((s, t) => s + (t.segKm || 0), 0);
  const addedIncludedKm = includedRaw
    .filter((t) => t._added)
    .reduce((s, t) => s + (t.segKm || 0), 0);

  const outstationKm = Math.round(includedRaw.reduce((s, t) => s + (t.segKm || 0), 0));
  const outstationDays = includedRaw.reduce((s, t) => s + (t.days || 0), 0);
  const maxDistKm = includedRaw.reduce((m, t) => Math.max(m, t.maxDistKm || 0), 0);
  const fullYearKm = yd._isManual
    ? outstationKm
    : Math.max(outstationKm, Math.round(yd.fullYearKm - excludedJsonKm + addedIncludedKm));

  return {
    ...yd,
    trips,
    allTracks: includedRaw.map((t) => t.track),
    outstationTrips: trips.length,
    outstationKm,
    outstationDays,
    maxDistKm,
    fullYearKm,
  };
}

function populateTripsEditor(yd) {
  const homeInput = $('input-home-city');
  homeInput.value = yd.homeCity || '';
  homeInput.classList.toggle('unmapped', !yd.homeCity);
  $('input-region-label').value = yd.regionLabel || '';

  const list = $('trip-list');
  list.innerHTML = '';

  yd.trips.forEach((tr, i) => {
    const row = document.createElement('div');
    row.className = 'trip-row' + (tr.isHero ? ' hero' : '') + (tr.excluded ? ' excluded' : '');

    const main = document.createElement('div');
    main.className = 'trip-row-main';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = `trip-include-${i + 1}`;
    cb.name = `trip-include-${i + 1}`;
    cb.className = 'trip-include-cb';
    cb.checked = !tr.excluded;
    cb.title = 'Include this trip in the reel';
    cb.setAttribute('aria-label', `Include trip ${i + 1}${tr.city ? ` (${tr.city})` : ''} in reel`);
    cb.addEventListener('change', () => {
      tr.excluded = !cb.checked;
      updateTripsSummary(yd);
    });

    const num = document.createElement('div');
    num.className = 'trip-num';
    num.textContent = String(i + 1).padStart(2, '0');

    const meta = document.createElement('div');
    meta.className = 'trip-meta';
    const dates = document.createElement('div');
    dates.className = 'trip-dates';
    dates.textContent = fmtDateShort(tr.startDate, tr.endDate);
    const stats = document.createElement('div');
    stats.className = 'trip-stats';
    stats.textContent = `${Math.round(tr.segKm).toLocaleString('en-US')} km · ${tr.days}d`;
    if (tr._added) {
      const addedBadge = document.createElement('span');
      addedBadge.className = 'trip-badge-added';
      addedBadge.textContent = 'Added';
      stats.appendChild(addedBadge);
    } else if (!tr.city) {
      const miss = document.createElement('span');
      miss.className = 'trip-badge-missing';
      miss.textContent = 'Unmapped';
      stats.appendChild(miss);
    }
    meta.append(dates, stats);

    const input = document.createElement('input');
    input.type = 'text';
    input.id = `trip-name-${i + 1}`;
    input.name = `trip-name-${i + 1}`;
    input.maxLength = 30;
    input.className = 'text-input trip-name-input' + (!tr.city ? ' unmapped' : '');
    input.placeholder = tr.cityContext ? `e.g. near ${tr.cityContext}` : 'Enter city or trip name (optional)';
    input.setAttribute('aria-label', `Trip ${i + 1} name`);
    input.value = tr.city || '';
    if (tr.cityContext) input.title = `Region: ${tr.cityContext}`;
    input.addEventListener('input', () => {
      tr.city = input.value.trim();
      input.classList.toggle('unmapped', false);
      updateTripsSummary(yd);
    });

    const modeSel = document.createElement('select');
    modeSel.id = `trip-mode-${i + 1}`;
    modeSel.name = `trip-mode-${i + 1}`;
    modeSel.className = 'text-input trip-mode-select';
    modeSel.setAttribute('aria-label', `Trip ${i + 1} mode of transport`);
    for (const [val, lbl] of [
      ['', 'No mode'],
      ['bike', 'Bike'],
      ['car', 'Car'],
      ['bus', 'Bus'],
      ['train', 'Train'],
      ['flight', 'Flight'],
    ]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      modeSel.appendChild(opt);
    }
    modeSel.value = tr.mode || '';
    modeSel.addEventListener('change', () => {
      tr.mode = modeSel.value;
    });

    const rightSlot = document.createElement('div');
    rightSlot.className = 'trip-row-right';
    if (tr._added) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-icon-del trip-del-btn';
      delBtn.title = 'Delete added trip';
      delBtn.setAttribute('aria-label', `Delete added trip ${tr.city || i + 1}`);
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        yd.trips.splice(i, 1);
        populateTripsEditor(yd);
      });
      rightSlot.appendChild(delBtn);
    }

    main.append(cb, num, meta, input, modeSel, rightSlot);
    row.appendChild(main);

    if (tr.cityContext) {
      const ctxEl = document.createElement('div');
      ctxEl.className = 'trip-context';
      ctxEl.textContent = tr.cityContext;
      row.appendChild(ctxEl);
    }

    if (tr.secondaryStops && tr.secondaryStops.length > 0) {
      const secWrap = document.createElement('div');
      secWrap.className = 'sec-stops';
      const lbl = document.createElement('span');
      lbl.className = 'sec-stops-lbl';
      lbl.textContent = 'Also stopped at:';
      secWrap.appendChild(lbl);
      tr.secondaryStops.forEach((s, siIdx) => {
        const si = document.createElement('input');
        si.type = 'text';
        si.id = `trip-${i + 1}-stop-${siIdx + 1}`;
        si.name = `trip-${i + 1}-stop-${siIdx + 1}`;
        si.maxLength = 24;
        si.className = 'sec-input';
        si.placeholder = 'Stop name';
        si.setAttribute('aria-label', `Trip ${i + 1} secondary stop ${siIdx + 1}`);
        si.value = s.name || '';
        si.addEventListener('input', () => {
          s.name = si.value.trim();
        });
        secWrap.appendChild(si);
      });
      row.appendChild(secWrap);
    }

    list.appendChild(row);
  });

  updateTripsSummary(yd);
  $('btn-back-year').textContent = yd._isDemo || yd._isManual ? 'Back' : 'Back to years';
}

async function openTripsEditor() {
  const yd = yearsData[selectedYearIdx];
  if (!yd) return;

  showView('trips');
  $('trips-year-label').textContent = `${yd.year} · REVIEW LABELS`;
  closeExtraTripForm();

  if (yd._geocoded) {
    $('geocode-bar').classList.add('hidden');
    $('trips-editor').classList.remove('hidden');
    populateTripsEditor(yd);
    return;
  }

  // Geocode once per year so user can review & rename before encoding
  activeAbort = new AbortController();
  const { signal } = activeAbort;
  $('trips-editor').classList.add('hidden');
  $('geocode-bar').classList.remove('hidden');
  $('geocode-status').textContent = 'Looking up place names from OpenStreetMap…';

  try {
    await geocodeYearLabels(
      yd,
      (msg) => {
        $('geocode-status').textContent = msg;
      },
      signal
    );
    yd._geocoded = true;
    activeAbort = null;
    $('geocode-bar').classList.add('hidden');
    $('trips-editor').classList.remove('hidden');
    populateTripsEditor(yd);
  } catch (err) {
    activeAbort = null;
    if (err?.name === 'AbortError') {
      showView('year');
      return;
    }
    // Still let the user name every trip manually if offline / rate-limited!
    yd._geocoded = true;
    $('geocode-bar').classList.add('hidden');
    $('trips-editor').classList.remove('hidden');
    populateTripsEditor(yd);
  }
}

async function startGeneration() {
  const yd = yearsData[selectedYearIdx];
  if (!yd) return;

  // Apply latest Home & Region subtitle edits right before render
  closeExtraTripForm();
  yd.homeCity = $('input-home-city').value.trim();
  yd.regionLabel = $('input-region-label').value.trim().toUpperCase();

  const renderYd = buildRenderYearData(yd);
  if (renderYd.trips.length === 0) {
    updateTripsSummary(yd);
    return;
  }

  activeAbort = new AbortController();
  const { signal } = activeAbort;

  revokeResultUrl();
  tileManager.clear();

  showView('render');
  $('render-year-label').textContent = `${renderYd.year} · RENDERING`;
  $('render-phase').textContent = 'Preparing your reel…';
  $('render-sub').textContent =
    'Everything runs privately inside this tab. Keep this window open until encoding finishes.';
  $('progress-fill').style.width = '2%';
  $('progress-pct').textContent = '0%';
  $('progress-eta').textContent = '';

  const canvas = $('render-canvas');
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b0f12';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    // 1. Download CORS-safe Esri World Imagery satellite tiles
    $('progress-fill').style.width = '4%';
    await tileManager.preloadForYear(
      renderYd,
      (msg, frac) => {
        $('render-phase').textContent = msg;
        const pct = Math.round(4 + frac * 26);
        $('progress-fill').style.width = `${pct}%`;
        $('progress-pct').textContent = `${pct}%`;
      },
      signal
    );

    // 2. Build renderer with selected theme & duration and preview opening frame immediately
    const renderer = new ReelRenderer(renderYd, tileManager, selectedTheme, selectedDuration);
    renderer.renderFrame(ctx, Math.min(1.9, renderer.introEnd * 0.45));

    // 3. Encode video locally (30 fps for silky fast browser exports on all laptops)
    const fps = 30;
    $('render-phase').textContent = hasWebCodecs()
      ? 'Encoding 1080×1920 MP4…'
      : 'Recording 1080×1920 video…';

    const result = await exportReelVideo({
      renderer,
      canvas,
      fps,
      onProgress: (frac, cur, tot, eta) => {
        const pct = Math.round(30 + frac * 70);
        $('progress-fill').style.width = `${pct}%`;
        $('progress-track')?.setAttribute('aria-valuenow', String(pct));
        $('progress-pct').textContent = `${pct}%`;
        $('progress-eta').textContent = fmtEta(eta);
        $('render-phase').textContent = `Rendering frame ${cur.toLocaleString()} / ${tot.toLocaleString()}…`;
      },
      signal,
    });

    tileManager.clear();

    currentBlobUrl = URL.createObjectURL(result.blob);
    const vid = $('result-video');
    vid.src = currentBlobUrl;
    vid.play().catch(() => {});

    const dl = $('btn-download');
    dl.href = currentBlobUrl;
    dl.download = `${renderYd.year}_Year_In_Motion.${result.ext}`;
    dl.textContent = `Download ${result.ext.toUpperCase()}`;

    const sizeMb = (result.blob.size / 1048576).toFixed(1);
    $('done-meta').textContent =
      `${renderYd.year} · ${Math.round(renderer.totalDuration)}s · 1080×1920 @ ${fps} fps · ${sizeMb} MB (${result.engine})`;

    $('btn-another-year').classList.toggle('hidden', yearsData.length <= 1);
    activeAbort = null;
    showView('done');
  } catch (err) {
    activeAbort = null;
    tileManager.clear();
    if (err?.name === 'AbortError') {
      showView('trips');
      return;
    }
    console.error(err);
    showView('upload');
    setUploadStatus(`Failed to generate reel: ${err?.message || err}`, true);
  }
}

// Wire UI events
const dropzone = $('dropzone');
const fileInput = $('file-input');

fileInput.addEventListener('change', (e) => {
  handleFile(e.target.files?.[0]);
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});
dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('dragover');
});
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  handleFile(e.dataTransfer?.files?.[0]);
});
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

function loadDemoData() {
  revokeResultUrl();
  tileManager.clear();
  yearsData = getDemoYears();
  selectedYearIdx = 0;
  setUploadStatus('');
  openTripsEditor();
}

// -------------------- Manual Trip Builder --------------------
function setManualStatus(msg, isError = false) {
  const el = $('manual-status');
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    el.classList.remove('error');
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  el.classList.toggle('error', isError);
}

let manualRowSeq = 0;
function addManualRow(place = '', start = '', end = '') {
  manualRowSeq++;
  const seq = manualRowSeq;
  const list = $('manual-trip-list');
  const row = document.createElement('div');
  row.className = 'manual-row';

  const inpPlace = document.createElement('input');
  inpPlace.type = 'text';
  inpPlace.id = `manual-place-${seq}`;
  inpPlace.name = `manual-place-${seq}`;
  inpPlace.className = 'text-input manual-place';
  inpPlace.placeholder = 'Destination city (e.g. Goa, India)';
  inpPlace.setAttribute('aria-label', 'Destination city');
  inpPlace.value = place;

  const inpStart = document.createElement('input');
  inpStart.type = 'date';
  inpStart.id = `manual-start-${seq}`;
  inpStart.name = `manual-start-${seq}`;
  inpStart.className = 'text-input manual-start';
  inpStart.setAttribute('aria-label', 'Trip start date');
  inpStart.value = start;

  const inpEnd = document.createElement('input');
  inpEnd.type = 'date';
  inpEnd.id = `manual-end-${seq}`;
  inpEnd.name = `manual-end-${seq}`;
  inpEnd.className = 'text-input manual-end';
  inpEnd.setAttribute('aria-label', 'Trip end date');
  inpEnd.value = end;

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn-icon-del';
  del.title = 'Remove trip';
  del.setAttribute('aria-label', 'Remove trip');
  del.textContent = '×';
  del.addEventListener('click', () => {
    if (list.children.length > 1) row.remove();
  });

  row.append(inpPlace, inpStart, inpEnd, del);
  list.appendChild(row);
}

function openManualBuilder() {
  setManualStatus('');
  const list = $('manual-trip-list');
  if (list.children.length === 0) {
    addManualRow('', '2026-02-14', '2026-02-16');
    addManualRow('', '2026-06-12', '2026-06-15');
    addManualRow('', '2026-10-20', '2026-10-24');
  }
  showView('manual');
}

async function forwardGeocode(query, signal) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=en&addressdetails=1&q=${encodeURIComponent(query)}`;
  const r = await fetch(url, { signal });
  if (!r.ok) return null;
  const arr = await r.json();
  if (!Array.isArray(arr) || !arr[0]) return null;
  const item = arr[0];
  const addr = item.address || {};
  const city =
    addr.city || addr.town || addr.village || addr.state || query.split(',')[0].trim();
  const region = [addr.state || addr.region, addr.country].filter(Boolean).join(' · ').toUpperCase();
  return { lat: +item.lat, lon: +item.lon, name: city, region };
}

function makeCurvedRoundTrip(home, dest, bend = 0.14, steps = 20) {
  // Smooth outward arc + subtly mirrored return arc so both legs look gorgeous on the map
  const dLat = dest[0] - home[0];
  const dLon = dest[1] - home[1];
  const dist = Math.hypot(dLat, dLon) || 1;
  const nx = -dLon / dist;
  const ny = dLat / dist;

  const arc = (a, b, sign) => {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const offset = Math.sin(Math.PI * t) * dist * bend * sign;
      pts.push([
        +(a[0] + (b[0] - a[0]) * t + ny * offset).toFixed(4),
        +(a[1] + (b[1] - a[1]) * t + nx * offset).toFixed(4),
      ]);
    }
    return pts;
  };
  const outLeg = arc(home, dest, 1);
  const backLeg = arc(dest, home, 0.55);
  return outLeg.concat(backLeg.slice(1));
}

async function buildManualYear() {
  const year = ($('manual-year').value.trim() || '2026').replace(/[^\d]/g, '').slice(0, 4) || '2026';
  const homeQuery = $('manual-home').value.trim();
  if (!homeQuery) {
    setManualStatus('Please enter your home city first.', true);
    return;
  }

  const rows = Array.from($('manual-trip-list').children)
    .map((r) => ({
      place: r.querySelector('.manual-place').value.trim(),
      start: r.querySelector('.manual-start').value,
      end: r.querySelector('.manual-end').value,
    }))
    .filter((r) => r.place.length > 0);

  if (rows.length === 0) {
    setManualStatus('Please add at least one destination.', true);
    return;
  }

  const btn = $('btn-manual-next');
  btn.disabled = true;
  activeAbort = new AbortController();
  const { signal } = activeAbort;
  try {
    setManualStatus(`Finding ${homeQuery}…`);
    const homeGeo = await forwardGeocode(homeQuery, signal);
    if (!homeGeo) {
      setManualStatus(`Could not find "${homeQuery}". Try adding the country (e.g. "Bengaluru, India").`, true);
      btn.disabled = false;
      activeAbort = null;
      return;
    }

    const trips = [];
    for (let i = 0; i < rows.length; i++) {
      await new Promise((r) => setTimeout(r, 1050));
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      setManualStatus(`Finding ${rows[i].place} (${i + 1}/${rows.length})…`);
      const geo = await forwardGeocode(rows[i].place, signal);
      if (!geo) {
        setManualStatus(`Could not find "${rows[i].place}". Try adding the state or country.`, true);
        btn.disabled = false;
        activeAbort = null;
        return;
      }
      const startDate = rows[i].start || `${year}-${String(Math.min(12, i * 2 + 2)).padStart(2, '0')}-10`;
      const endDate = rows[i].end && rows[i].end >= startDate ? rows[i].end : startDate;
      const days = Math.max(1, Math.round((Date.parse(endDate + 'T00:00:00Z') - Date.parse(startDate + 'T00:00:00Z')) / 86400000) + 1);
      const oneWay = haversineKm([homeGeo.lat, homeGeo.lon], [geo.lat, geo.lon]);
      const roundTripKm = Math.round(oneWay * 2 * 1.22); // Realistic highway factor
      const track = makeCurvedRoundTrip([homeGeo.lat, homeGeo.lon], [geo.lat, geo.lon], 0.14);

      trips.push({
        id: i + 1,
        startDate,
        endDate,
        days,
        isHero: days >= 2 || oneWay >= 120,
        segKm: Math.max(20, roundTripKm),
        pathKm: Math.max(20, roundTripKm),
        maxDistKm: Math.round(oneWay),
        destLat: geo.lat,
        destLon: geo.lon,
        farLat: geo.lat,
        farLon: geo.lon,
        city: geo.name,
        secondaryStops: [],
        track,
      });
    }

    trips.sort((a, b) => a.startDate.localeCompare(b.startDate));
    trips.forEach((t, i) => (t.id = i + 1));

    const outKm = trips.reduce((s, t) => s + t.segKm, 0);
    const yd = {
      year,
      homeCenter: [homeGeo.lat, homeGeo.lon],
      homeCity: homeGeo.name,
      regionLabel: homeGeo.region,
      fullYearKm: outKm,
      outstationKm: outKm,
      outstationTrips: trips.length,
      outstationDays: trips.reduce((s, t) => s + t.days, 0),
      maxDistKm: trips.reduce((m, t) => Math.max(m, t.maxDistKm), 0),
      trips,
      allTracks: trips.map((t) => t.track),
      privacyRadiusKm: 0,
      _geocoded: true,
      _isManual: true,
    };

    yearsData = [yd];
    selectedYearIdx = 0;
    setManualStatus('');
    btn.disabled = false;
    activeAbort = null;
    openTripsEditor();
  } catch (err) {
    activeAbort = null;
    btn.disabled = false;
    if (err?.name === 'AbortError') {
      setManualStatus('');
      return;
    }
    console.error(err);
    setManualStatus(`Lookup failed: ${err?.message || err}`, true);
  }
}

$('btn-demo').addEventListener('click', loadDemoData);
$('btn-manual').addEventListener('click', openManualBuilder);
document.querySelectorAll('[data-open-manual]').forEach((el) => {
  el.addEventListener('click', openManualBuilder);
});

// Export guide platform tabs (auto-select iPhone for iOS visitors!)
function selectGuideTab(platform) {
  const isIos = platform === 'iphone';
  $('tab-android').classList.toggle('selected', !isIos);
  $('tab-android').setAttribute('aria-selected', String(!isIos));
  $('tab-iphone').classList.toggle('selected', isIos);
  $('tab-iphone').setAttribute('aria-selected', String(isIos));
  $('panel-android').classList.toggle('active', !isIos);
  $('panel-iphone').classList.toggle('active', isIos);
}
$('tab-android').addEventListener('click', () => selectGuideTab('android'));
$('tab-iphone').addEventListener('click', () => selectGuideTab('iphone'));
if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
  selectGuideTab('iphone');
}

// Show compact tip only inside Instagram / Facebook in-app browsers
if (/Instagram|FBAN|FBAV|FB_IAB/i.test(navigator.userAgent)) {
  const inappBanner = $('inapp-banner');
  inappBanner?.classList.remove('hidden');
  $('btn-dismiss-inapp')?.addEventListener('click', () => {
    inappBanner?.classList.add('hidden');
  });
}

// -------------------- Add Missing Trip (on Review screen) --------------------
function setExtraTripStatus(msg, isError = false) {
  const el = $('extra-trip-status');
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    el.classList.remove('error');
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  el.classList.toggle('error', isError);
}

function closeExtraTripForm() {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  setExtraTripStatus('');
  $('extra-trip-form').classList.add('hidden');
  $('btn-add-extra-trip').classList.remove('hidden');
  $('btn-extra-trip-save').disabled = false;
}

function openExtraTripForm() {
  const yd = yearsData[selectedYearIdx];
  const yr = yd?.year || '2026';
  $('extra-trip-place').value = '';
  $('extra-trip-start').value = `${yr}-06-15`;
  $('extra-trip-end').value = `${yr}-06-16`;
  $('extra-trip-mode').value = '';
  setExtraTripStatus('');
  $('btn-add-extra-trip').classList.add('hidden');
  $('extra-trip-form').classList.remove('hidden');
  $('extra-trip-place').focus();
}

async function saveExtraTrip() {
  const yd = yearsData[selectedYearIdx];
  if (!yd) return;
  const query = $('extra-trip-place').value.trim();
  if (!query) {
    setExtraTripStatus('Enter a destination city (e.g. "Mysuru, India").', true);
    return;
  }
  if (!yd.homeCenter || yd.homeCenter.length < 2) {
    setExtraTripStatus('Missing home area coordinates for this year.', true);
    return;
  }

  const saveBtn = $('btn-extra-trip-save');
  saveBtn.disabled = true;
  activeAbort = new AbortController();
  const { signal } = activeAbort;

  try {
    setExtraTripStatus(`Finding ${query}…`);
    const geo = await forwardGeocode(query, signal);
    if (!geo) {
      setExtraTripStatus(`Could not find "${query}". Try adding the state or country.`, true);
      saveBtn.disabled = false;
      activeAbort = null;
      return;
    }

    const startDate = $('extra-trip-start').value || `${yd.year}-06-15`;
    const rawEnd = $('extra-trip-end').value;
    const endDate = rawEnd && rawEnd >= startDate ? rawEnd : startDate;
    const days = Math.max(
      1,
      Math.round((Date.parse(endDate + 'T00:00:00Z') - Date.parse(startDate + 'T00:00:00Z')) / 86400000) + 1
    );
    const oneWay = haversineKm(yd.homeCenter, [geo.lat, geo.lon]);
    const roundTripKm = Math.round(oneWay * 2 * 1.22);
    const track = makeCurvedRoundTrip(yd.homeCenter, [geo.lat, geo.lon], 0.14);

    yd.trips.push({
      id: yd.trips.length + 1,
      startDate,
      endDate,
      days,
      isHero: days >= 2 || oneWay >= 120,
      segKm: Math.max(20, roundTripKm),
      pathKm: Math.max(20, roundTripKm),
      maxDistKm: Math.round(oneWay),
      destLat: geo.lat,
      destLon: geo.lon,
      farLat: geo.lat,
      farLon: geo.lon,
      city: geo.name,
      cityContext: geo.region || '',
      mode: $('extra-trip-mode').value || '',
      secondaryStops: [],
      track,
      _added: true,
      excluded: false,
    });

    yd.trips.sort((a, b) => a.startDate.localeCompare(b.startDate));
    yd.trips.forEach((t, idx) => {
      t.id = idx + 1;
    });

    activeAbort = null;
    closeExtraTripForm();
    populateTripsEditor(yd);
  } catch (err) {
    activeAbort = null;
    saveBtn.disabled = false;
    if (err?.name === 'AbortError') {
      setExtraTripStatus('');
      return;
    }
    console.error(err);
    setExtraTripStatus(`Lookup failed: ${err?.message || err}`, true);
  }
}

$('btn-add-extra-trip').addEventListener('click', openExtraTripForm);
$('btn-extra-trip-cancel').addEventListener('click', closeExtraTripForm);
$('btn-extra-trip-save').addEventListener('click', saveExtraTrip);
$('extra-trip-place').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveExtraTrip();
  }
});

$('btn-manual-back').addEventListener('click', () => {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  showView('upload');
});
$('btn-add-manual-trip').addEventListener('click', () => addManualRow());
$('btn-manual-next').addEventListener('click', buildManualYear);

// Theme picker
document.querySelectorAll('#theme-picker .theme-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    selectedTheme = chip.dataset.theme || 'classic';
    document.querySelectorAll('#theme-picker .theme-chip').forEach((c) => {
      const sel = c === chip;
      c.classList.toggle('selected', sel);
      c.setAttribute('aria-checked', sel ? 'true' : 'false');
    });
  });
});

// Duration picker
document.querySelectorAll('#duration-picker .duration-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    selectedDuration = Number(chip.dataset.duration) || 60;
    document.querySelectorAll('#duration-picker .duration-chip').forEach((c) => {
      const sel = c === chip;
      c.classList.toggle('selected', sel);
      c.setAttribute('aria-checked', sel ? 'true' : 'false');
    });
  });
});

$('btn-to-trips').addEventListener('click', openTripsEditor);
$('btn-back-year').addEventListener('click', () => {
  closeExtraTripForm();
  const yd = yearsData[selectedYearIdx];
  if (yd?._isManual) showView('manual');
  else if (yd?._isDemo) showView('upload');
  else showView('year');
});
$('input-home-city').addEventListener('input', (e) => {
  e.target.classList.toggle('unmapped', !e.target.value.trim());
});
$('btn-generate').addEventListener('click', startGeneration);
$('btn-reset-1').addEventListener('click', clearAllData);
$('btn-cancel').addEventListener('click', () => activeAbort?.abort());
$('btn-edit-names').addEventListener('click', () => {
  revokeResultUrl();
  tileManager.clear();
  openTripsEditor();
});
$('btn-another-year').addEventListener('click', () => {
  revokeResultUrl();
  tileManager.clear();
  showView('year');
});
$('btn-clear-all').addEventListener('click', clearAllData);
