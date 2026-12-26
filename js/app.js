import { parseTimelineFile, geocodeYearLabels } from './timelineParser.js';
import { TileManager } from './tileManager.js';
import { ReelRenderer } from './reelRenderer.js';
import { exportReelVideo, hasWebCodecs } from './videoExporter.js';

const $ = (id) => document.getElementById(id);

const views = {
  upload: $('view-upload'),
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
  showView('upload');
}

function renderYearCards() {
  const grid = $('year-grid');
  grid.innerHTML = '';
  yearsData.forEach((yd, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'year-card' + (idx === selectedYearIdx ? ' selected' : '');
    btn.innerHTML = `
      <div class="yc-year">${yd.year}</div>
      <div class="yc-meta">${yd.outstationTrips} trip${yd.outstationTrips === 1 ? '' : 's'} · ${yd.outstationKm.toLocaleString('en-US')} km<br/>${yd.outstationDays} travel day${yd.outstationDays === 1 ? '' : 's'}</div>
    `;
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

function populateTripsEditor(yd) {
  const homeInput = $('input-home-city');
  homeInput.value = yd.homeCity || '';
  homeInput.classList.toggle('unmapped', !yd.homeCity);
  $('input-region-label').value = yd.regionLabel || '';

  const list = $('trip-list');
  list.innerHTML = '';

  let unmappedCount = 0;
  yd.trips.forEach((tr, i) => {
    if (!tr.city) unmappedCount++;
    const row = document.createElement('div');
    row.className = 'trip-row' + (tr.isHero ? ' hero' : '');

    const main = document.createElement('div');
    main.className = 'trip-row-main';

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
    if (!tr.city) {
      const miss = document.createElement('span');
      miss.className = 'trip-badge-missing';
      miss.textContent = 'Unmapped';
      stats.appendChild(miss);
    }
    meta.append(dates, stats);

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 30;
    input.className = 'text-input' + (!tr.city ? ' unmapped' : '');
    input.placeholder = 'Enter city or trip name (optional)';
    input.value = tr.city || '';
    input.addEventListener('input', () => {
      tr.city = input.value.trim();
      input.classList.toggle('unmapped', false);
    });

    main.append(num, meta, input);
    row.appendChild(main);

    if (tr.secondaryStops && tr.secondaryStops.length > 0) {
      const secWrap = document.createElement('div');
      secWrap.className = 'sec-stops';
      const lbl = document.createElement('span');
      lbl.className = 'sec-stops-lbl';
      lbl.textContent = 'Also stopped at:';
      secWrap.appendChild(lbl);
      tr.secondaryStops.forEach((s) => {
        const si = document.createElement('input');
        si.type = 'text';
        si.maxLength = 24;
        si.className = 'sec-input';
        si.placeholder = 'Stop name';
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

  if (unmappedCount > 0) {
    $('trips-sub').textContent = `Auto-filled from OpenStreetMap. ${unmappedCount} place${unmappedCount === 1 ? ' was' : 's were'} unmapped (highlighted) — type a name or leave blank.`;
  } else {
    $('trips-sub').textContent = 'Auto-filled from OpenStreetMap. Rename anything or leave as-is before rendering.';
  }
}

async function openTripsEditor() {
  const yd = yearsData[selectedYearIdx];
  if (!yd) return;

  showView('trips');
  $('trips-year-label').textContent = `${yd.year} · REVIEW LABELS`;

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
  yd.homeCity = $('input-home-city').value.trim();
  yd.regionLabel = $('input-region-label').value.trim().toUpperCase();

  activeAbort = new AbortController();
  const { signal } = activeAbort;

  revokeResultUrl();
  tileManager.clear();

  showView('render');
  $('render-year-label').textContent = `${yd.year} · RENDERING`;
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
      yd,
      (msg, frac) => {
        $('render-phase').textContent = msg;
        const pct = Math.round(4 + frac * 26);
        $('progress-fill').style.width = `${pct}%`;
        $('progress-pct').textContent = `${pct}%`;
      },
      signal
    );

    // 2. Build renderer & preview opening frame immediately
    const renderer = new ReelRenderer(yd, tileManager);
    renderer.renderFrame(ctx, 1.9);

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
    dl.download = `${yd.year}_Year_In_Motion.${result.ext}`;
    dl.textContent = `Download ${result.ext.toUpperCase()}`;

    const sizeMb = (result.blob.size / 1048576).toFixed(1);
    $('done-meta').textContent =
      `${yd.year} · ${Math.round(renderer.totalDuration)}s · 1080×1920 @ ${fps} fps · ${sizeMb} MB (${result.engine})`;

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

$('btn-to-trips').addEventListener('click', openTripsEditor);
$('btn-back-year').addEventListener('click', () => showView('year'));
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
