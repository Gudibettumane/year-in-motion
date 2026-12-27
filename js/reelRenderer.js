// High-craft 1080x1920 editorial satellite travel reel renderer (Canvas2D).
import { BASE_Z, latLonToMerc } from './tileManager.js';

export const REEL_W = 1080;
export const REEL_H = 1920;

export const THEMES = {
  classic: {
    id: 'classic',
    name: 'Classic Vibrant',
    accent: '#FF6B2B',
    glow: 'rgba(255, 118, 28, 0.85)',
    heat: 'rgba(255, 130, 30, 0.42)',
    haloCore: 'rgba(255, 150, 60, 0.92)',
    haloMid: 'rgba(255, 107, 43, 0.42)',
    haloOuter: 'rgba(255, 107, 43, 0)',
    badgeFill: 'rgba(255, 107, 43, 0.16)',
    badgeStroke: 'rgba(255, 107, 43, 0.62)',
    badgeText: 'rgba(255, 238, 226, 0.96)',
    coreLine: 'rgba(255, 234, 218, 0.85)',
    mapFilter: 'contrast(1.06) saturate(1.18) brightness(0.95)',
    cardFill: 'rgba(10, 14, 18, 0.68)',
    dimTint: '8, 12, 16',
  },
  dark: {
    id: 'dark',
    name: 'Dark Cinematic',
    accent: '#F5B041',
    glow: 'rgba(245, 176, 65, 0.90)',
    heat: 'rgba(245, 176, 65, 0.46)',
    haloCore: 'rgba(255, 214, 120, 0.95)',
    haloMid: 'rgba(245, 176, 65, 0.44)',
    haloOuter: 'rgba(245, 176, 65, 0)',
    badgeFill: 'rgba(245, 176, 65, 0.15)',
    badgeStroke: 'rgba(245, 176, 65, 0.62)',
    badgeText: 'rgba(255, 245, 220, 0.96)',
    coreLine: 'rgba(255, 248, 225, 0.90)',
    mapFilter: 'brightness(0.56) contrast(1.22) saturate(0.45)',
    cardFill: 'rgba(8, 10, 14, 0.74)',
    dimTint: '6, 8, 12',
  },
  emerald: {
    id: 'emerald',
    name: 'Minimal Emerald',
    accent: '#34D399',
    glow: 'rgba(52, 211, 153, 0.88)',
    heat: 'rgba(52, 211, 153, 0.40)',
    haloCore: 'rgba(140, 250, 208, 0.95)',
    haloMid: 'rgba(52, 211, 153, 0.42)',
    haloOuter: 'rgba(52, 211, 153, 0)',
    badgeFill: 'rgba(52, 211, 153, 0.14)',
    badgeStroke: 'rgba(52, 211, 153, 0.58)',
    badgeText: 'rgba(220, 255, 240, 0.96)',
    coreLine: 'rgba(224, 255, 243, 0.88)',
    mapFilter: 'brightness(0.76) contrast(1.14) saturate(0.78) hue-rotate(-10deg)',
    cardFill: 'rgba(7, 15, 14, 0.70)',
    dimTint: '6, 14, 13',
  },
  multicolor: {
    id: 'multicolor',
    name: 'Multi-Color',
    accent: '#FF6B2B',
    palette: [
      '#FF6B2B', // Sunset Orange
      '#38BDF8', // Sky Cyan
      '#FACC15', // Solar Gold
      '#34D399', // Mint Emerald
      '#F472B6', // Coral Rose
      '#A78BFA', // Soft Violet
      '#FB7185', // Warm Crimson
      '#2DD4BF', // Teal Aqua
      '#FB923C', // Amber Tangerine
      '#60A5FA', // Cobalt Blue
    ],
    glow: 'rgba(255, 118, 28, 0.85)',
    heat: 'rgba(255, 130, 30, 0.42)',
    haloCore: 'rgba(255, 255, 255, 0.92)',
    haloMid: 'rgba(255, 107, 43, 0.42)',
    haloOuter: 'rgba(255, 107, 43, 0)',
    badgeFill: 'rgba(56, 189, 248, 0.15)',
    badgeStroke: 'rgba(56, 189, 248, 0.58)',
    badgeText: 'rgba(224, 247, 255, 0.96)',
    coreLine: 'rgba(255, 255, 255, 0.88)',
    mapFilter: 'brightness(0.72) contrast(1.16) saturate(0.70)',
    cardFill: 'rgba(10, 13, 18, 0.72)',
    dimTint: '8, 11, 16',
  },
};

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const FONT_DISPLAY = '"Bahnschrift", "DIN Alternate", "Segoe UI", "Inter", system-ui, sans-serif';
const FONT_UI = '"Segoe UI", "Inter", system-ui, -apple-system, sans-serif';

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smoothstep = (t) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
const easeInOutCubic = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const lerp = (a, b, t) => a + (b - a) * t;

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function formatDateRange(d0, d1) {
  const a = new Date(d0 + 'T00:00:00Z');
  const b = new Date(d1 + 'T00:00:00Z');
  const am = MONTHS[a.getUTCMonth()];
  const ad = a.getUTCDate();
  const bm = MONTHS[b.getUTCMonth()];
  const bd = b.getUTCDate();
  if (d0 === d1) return `${am} ${ad}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${am} ${ad}–${bd}`;
  return `${am} ${ad}–${bm} ${bd}`;
}

function drawTrackedText(ctx, text, x, y, tracking = 0, align = 'center') {
  if (!tracking) {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1);
  let cx = x;
  if (align === 'center') cx = x - total / 2;
  else if (align === 'right') cx = x - total;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += widths[i] + tracking;
  }
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function measureTrack(latLonTrack) {
  const pts = [];
  for (const [lat, lon] of latLonTrack) {
    const m = latLonToMerc(lat, lon, BASE_Z);
    if (!pts.length || Math.hypot(m[0] - pts[pts.length - 1][0], m[1] - pts[pts.length - 1][1]) > 0.5) {
      pts.push(m);
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, cum, total: cum[cum.length - 1] || 0 };
}

function sliceTrack(track, targetDist) {
  const { pts, cum, total } = track;
  if (pts.length <= 1 || targetDist <= 0) return { sub: pts.slice(0, 1), head: pts[0] };
  if (targetDist >= total) return { sub: pts, head: pts[pts.length - 1] };
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= targetDist) lo = mid;
    else hi = mid;
  }
  const seg = cum[lo + 1] - cum[lo];
  const f = seg <= 1e-6 ? 0 : (targetDist - cum[lo]) / seg;
  const head = [
    pts[lo][0] + f * (pts[lo + 1][0] - pts[lo][0]),
    pts[lo][1] + f * (pts[lo + 1][1] - pts[lo][1]),
  ];
  const sub = pts.slice(0, lo + 1);
  sub.push(head);
  return { sub, head };
}

function computeFitCam(pts, padX = 145, padTop = 350, padBot = 520, minZ = 3.0, maxZ = 10.6) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  const bw = Math.max(180, x1 - x0);
  const bh = Math.max(180, y1 - y0);
  const bpp = Math.max(bw / (REEL_W - padX * 2), bh / (REEL_H - padTop - padBot));
  const zoom = Math.max(minZ, Math.min(maxZ, BASE_Z - Math.log2(bpp)));
  const effBpp = Math.pow(2, BASE_Z - zoom);
  const safeCy = (padTop + (REEL_H - padBot)) / 2;
  const offsetYPx = safeCy - REEL_H / 2;
  return [(x0 + x1) / 2, (y0 + y1) / 2 - offsetYPx * effBpp, zoom];
}

function toScreen(pt, camBx, camBy, camZ) {
  const bpp = Math.pow(2, BASE_Z - camZ);
  return [(pt[0] - camBx) / bpp + REEL_W / 2, (pt[1] - camBy) / bpp + REEL_H / 2];
}

function tracePolyline(ctx, pts, camBx, camBy, camZ) {
  if (pts.length < 2) return false;
  const bpp = Math.pow(2, BASE_Z - camZ);
  ctx.beginPath();
  ctx.moveTo((pts[0][0] - camBx) / bpp + REEL_W / 2, (pts[0][1] - camBy) / bpp + REEL_H / 2);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo((pts[i][0] - camBx) / bpp + REEL_W / 2, (pts[i][1] - camBy) / bpp + REEL_H / 2);
  }
  return true;
}

const DURATION_PRESETS = {
  30: { intro: 2.6, trips: 19.0, heatmap: 4.2, outro: 4.2 },
  45: { intro: 3.4, trips: 30.2, heatmap: 5.7, outro: 5.7 },
  60: { intro: 4.2, trips: 41.4, heatmap: 7.2, outro: 7.2 },
  90: { intro: 5.0, trips: 66.0, heatmap: 9.5, outro: 9.5 },
};

const MODE_LABELS = {
  bike: 'BIKE',
  car: 'CAR',
  bus: 'BUS',
  train: 'TRAIN',
  flight: 'FLIGHT',
};

function drawModeIcon(ctx, mode, cx, cy, size, color = '#FFFFFF', angleRad = 0, cutoutColor = '#0c1117') {
  if (!mode) return;
  const s = size / 24;
  ctx.save();
  ctx.translate(cx, cy);
  if (angleRad) ctx.rotate(angleRad);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (mode === 'flight') {
    ctx.beginPath();
    ctx.moveTo(10.5, 0);
    ctx.quadraticCurveTo(9, -1.6, 4.5, -1.6);
    ctx.lineTo(1.2, -1.6);
    ctx.lineTo(-4.2, -9.8);
    ctx.lineTo(-6.3, -9.8);
    ctx.lineTo(-2.5, -1.6);
    ctx.lineTo(-7.2, -1.5);
    ctx.lineTo(-9.6, -4.6);
    ctx.lineTo(-11.0, -4.6);
    ctx.lineTo(-9.4, 0);
    ctx.lineTo(-11.0, 4.6);
    ctx.lineTo(-9.6, 4.6);
    ctx.lineTo(-7.2, 1.5);
    ctx.lineTo(-2.5, 1.6);
    ctx.lineTo(-6.3, 9.8);
    ctx.lineTo(-4.2, 9.8);
    ctx.lineTo(1.2, 1.6);
    ctx.lineTo(4.5, 1.6);
    ctx.quadraticCurveTo(9, 1.6, 10.5, 0);
    ctx.closePath();
    ctx.fill();
  } else if (mode === 'car') {
    ctx.beginPath();
    ctx.moveTo(-9.5, 3);
    ctx.lineTo(-9.5, -0.2);
    ctx.quadraticCurveTo(-9.2, -1.6, -7.2, -2);
    ctx.lineTo(-4.4, -6.2);
    ctx.quadraticCurveTo(-3.4, -7.2, -1.8, -7.2);
    ctx.lineTo(3.2, -7.2);
    ctx.quadraticCurveTo(4.8, -7.2, 5.8, -5.8);
    ctx.lineTo(8.0, -2.0);
    ctx.quadraticCurveTo(9.8, -1.4, 9.8, 0.4);
    ctx.lineTo(9.8, 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = cutoutColor;
    ctx.beginPath();
    ctx.moveTo(-3.6, -2.1);
    ctx.lineTo(-1.8, -5.4);
    ctx.lineTo(3.4, -5.4);
    ctx.lineTo(5.2, -2.1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-5.4, 3.2, 3.0, 0, Math.PI * 2);
    ctx.arc(5.4, 3.2, 3.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-5.4, 3.2, 2.0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(5.4, 3.2, 2.0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (mode === 'bus') {
    roundRectPath(ctx, -9.5, -7.8, 19, 11.4, 2.6);
    ctx.fill();
    ctx.fillStyle = cutoutColor;
    roundRectPath(ctx, -7.6, -5.8, 4.2, 4.0, 0.8);
    ctx.fill();
    roundRectPath(ctx, -2.2, -5.8, 4.4, 4.0, 0.8);
    ctx.fill();
    roundRectPath(ctx, 3.4, -5.8, 4.2, 4.0, 0.8);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-5.3, 3.8, 3.0, 0, Math.PI * 2);
    ctx.arc(5.3, 3.8, 3.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-5.3, 3.8, 2.0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(5.3, 3.8, 2.0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (mode === 'train') {
    roundRectPath(ctx, -7.0, -9.2, 14.0, 14.2, 3.4);
    ctx.fill();
    ctx.fillStyle = cutoutColor;
    roundRectPath(ctx, -4.9, -6.5, 9.8, 5.2, 1.4);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-3.5, 2.2, 1.35, 0, Math.PI * 2);
    ctx.arc(3.5, 2.2, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-4.8, 5.5);
    ctx.lineTo(-7.2, 9.2);
    ctx.moveTo(4.8, 5.5);
    ctx.lineTo(7.2, 9.2);
    ctx.moveTo(-5.8, 7.8);
    ctx.lineTo(5.8, 7.8);
    ctx.stroke();
  } else if (mode === 'bike') {
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(-6.4, 3.8, 3.7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(6.4, 3.8, 3.7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-6.4, 3.8);
    ctx.lineTo(-1.2, 3.8);
    ctx.lineTo(3.6, -2.6);
    ctx.lineTo(-2.8, -2.6);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6.4, 3.8);
    ctx.lineTo(3.2, -5.8);
    ctx.lineTo(5.8, -5.8);
    ctx.moveTo(-2.8, -2.6);
    ctx.lineTo(-4.0, -5.0);
    ctx.moveTo(-5.8, -5.0);
    ctx.lineTo(-1.8, -5.0);
    ctx.stroke();
  }
  ctx.restore();
}

export class ReelRenderer {
  constructor(yearData, tileManager, themeId = 'classic', targetDurationSec = 60) {
    this.data = yearData;
    this.tiles = tileManager;
    this.theme = THEMES[themeId] || THEMES.classic;
    this.homeMerc = latLonToMerc(yearData.homeCenter[0], yearData.homeCenter[1], BASE_Z);

    // Pre-measure all tracks (for heatmap) and spotlight trips
    this.allMeasuredTracks = yearData.allTracks.map(measureTrack);

    // Dynamic duration matching user's chosen preset (30s / 45s / 60s / 90s)
    const preset = DURATION_PRESETS[Number(targetDurationSec)] || DURATION_PRESETS[60];
    this.introEnd = preset.intro;
    const targetTripsSec = preset.trips;
    const rawWeights = yearData.trips.map((t) => (t.isHero ? 1.65 : 0.95));
    const wSum = rawWeights.reduce((a, b) => a + b, 0) || 1;

    let cursor = this.introEnd;
    let cumKm = 0;
    this.trips = yearData.trips.map((t, i) => {
      const m = measureTrack(t.track);
      const dur = (rawWeights[i] / wSum) * targetTripsSec;
      const fitCam = computeFitCam(m.pts, 145, 350, 535, 3.0, 10.65);
      const destMerc = latLonToMerc(t.destLat, t.destLon, BASE_Z);
      const destCam = [destMerc[0], destMerc[1], Math.min(11.1, fitCam[2] + 0.75)];
      const tripColor = this.theme.palette ? this.theme.palette[i % this.theme.palette.length] : this.theme.accent;
      const item = {
        ...t,
        color: tripColor,
        measured: m,
        fitCam,
        destMerc,
        destCam,
        secMerc: t.secondaryStops.map((s) => ({ ...s, merc: latLonToMerc(s.lat, s.lon, BASE_Z) })),
        dateLabel: formatDateRange(t.startDate, t.endDate),
        t0: cursor,
        t1: cursor + dur,
        kmBefore: cumKm,
        kmAfter: cumKm + t.segKm,
      };
      cursor += dur;
      cumKm += t.segKm;
      return item;
    });

    // Scale odometer smoothly to exact total outstation km (in case >14 trips were capped)
    this.kmScale = cumKm > 0 ? yearData.outstationKm / cumKm : 1;

    this.tripsEnd = cursor;
    this.heatmapEnd = this.tripsEnd + preset.heatmap;
    this.totalDuration = this.heatmapEnd + preset.outro;

    const allPts = this.allMeasuredTracks.flatMap((m) => m.pts);
    this.fullCam = computeFitCam(allPts, 130, 360, 410, 2.8, 10.2);
    this.introStartCam = [this.fullCam[0], this.fullCam[1], Math.max(2.1, this.fullCam[2] - 2.3)];

    this.tripMarksFrac = this.trips.map(
      (t) => ((t.t0 + t.t1) / 2 - this.introEnd) / Math.max(0.1, this.tripsEnd - this.introEnd)
    );

    // Build deduplicated overview city labels (max 5 including home)
    const ov = [];
    if (yearData.homeCity && yearData.homeCity.trim()) {
      ov.push({ name: yearData.homeCity.trim(), merc: this.homeMerc, isPrimary: false, score: 1e9 });
    }
    for (const t of this.trips) {
      const nm = (t.city || '').trim();
      if (!nm) continue;
      if (ov.some((o) => o.name.toLowerCase() === nm.toLowerCase())) continue;
      ov.push({ name: nm, merc: t.destMerc, isPrimary: t.isHero, color: t.color, score: t.segKm * (t.isHero ? 1.5 : 1) });
    }
    const homeArr = ov.filter((o) => o.score === 1e9);
    const destArr = ov.filter((o) => o.score !== 1e9).sort((a, b) => b.score - a.score).slice(0, 4);
    this.overviewPins = homeArr.concat(destArr);

    // Pre-build offscreen frosted blur helper canvas
    this._blurCanvas = document.createElement('canvas');
    this._blurCanvas.width = 450;
    this._blurCanvas.height = 430;
    this._blurCtx = this._blurCanvas.getContext('2d');

    // Pre-build offscreen vignette+scrim overlay
    this._vigCanvas = document.createElement('canvas');
    this._vigCanvas.width = REEL_W;
    this._vigCanvas.height = REEL_H;
    this._buildVignetteOverlay();

    // Offscreen quarter-res canvas for smooth corridor heatmap glow
    this._heatCanvas = document.createElement('canvas');
    this._heatCanvas.width = REEL_W / 4;
    this._heatCanvas.height = REEL_H / 4;
    this._heatCtx = this._heatCanvas.getContext('2d');
  }

  _buildVignetteOverlay() {
    const c = this._vigCanvas.getContext('2d');
    const rg = c.createRadialGradient(REEL_W / 2, REEL_H / 2, REEL_W * 0.35, REEL_W / 2, REEL_H / 2, REEL_H * 0.65);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(1, 'rgba(0,0,0,0.34)');
    c.fillStyle = rg;
    c.fillRect(0, 0, REEL_W, REEL_H);

    const tg = c.createLinearGradient(0, 0, 0, 390);
    tg.addColorStop(0, 'rgba(0,0,0,0.38)');
    tg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = tg;
    c.fillRect(0, 0, REEL_W, 390);

    const bg = c.createLinearGradient(0, 1260, 0, REEL_H);
    bg.addColorStop(0, 'rgba(0,0,0,0)');
    bg.addColorStop(1, 'rgba(0,0,0,0.48)');
    c.fillStyle = bg;
    c.fillRect(0, 1260, REEL_W, REEL_H - 1260);
  }

  _interpCam(a, b, u) {
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  }

  _getCamera(tSec) {
    if (tSec < this.introEnd) {
      return this._interpCam(this.introStartCam, this.fullCam, easeInOutCubic(tSec / this.introEnd));
    }
    if (tSec < this.tripsEnd) {
      for (let i = 0; i < this.trips.length; i++) {
        const tr = this.trips[i];
        if (tSec <= tr.t1 || i === this.trips.length - 1) {
          const u = clamp01((tSec - tr.t0) / (tr.t1 - tr.t0));
          const prev = i === 0 ? this.fullCam : this.trips[i - 1].fitCam;
          if (tr.isHero) {
            const target = [
              lerp(tr.fitCam[0], tr.destCam[0], 0.52),
              lerp(tr.fitCam[1], tr.destCam[1], 0.52),
              lerp(tr.fitCam[2], tr.destCam[2], 0.42),
            ];
            if (u < 0.28) return this._interpCam(prev, tr.fitCam, easeInOutCubic(u / 0.28));
            if (u < 0.62) return this._interpCam(tr.fitCam, target, easeInOutCubic((u - 0.28) / 0.34));
            return this._interpCam(target, tr.fitCam, easeInOutCubic((u - 0.62) / 0.38));
          } else {
            return u < 0.36 ? this._interpCam(prev, tr.fitCam, easeInOutCubic(u / 0.36)) : tr.fitCam;
          }
        }
      }
      return this.fullCam;
    }
    if (tSec < this.heatmapEnd) {
      const heatmapDur = Math.max(0.1, this.heatmapEnd - this.tripsEnd);
      const pullDur = Math.min(1.5, heatmapDur * 0.25);
      const u = easeInOutCubic(Math.min(1, (tSec - this.tripsEnd) / pullDur));
      const base = this._interpCam(this.trips[this.trips.length - 1].fitCam, this.fullCam, u);
      const breathe = 0.08 * smoothstep((tSec - this.tripsEnd - pullDur) / Math.max(0.1, heatmapDur - pullDur));
      return [base[0], base[1], base[2] + breathe];
    }
    const u = (tSec - this.heatmapEnd) / Math.max(0.1, this.totalDuration - this.heatmapEnd);
    return [this.fullCam[0], this.fullCam[1], this.fullCam[2] + 0.08 + 0.12 * smoothstep(u)];
  }

  _drawCompletedTrails(ctx, tracksPts, camBx, camBy, camZ, alpha = 0.62, width = 3.0, colors = null) {
    if (!tracksPts.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Subtle dark casing
    ctx.strokeStyle = `rgba(0, 0, 0, ${(0.28 * alpha).toFixed(3)})`;
    ctx.lineWidth = width + 3.2;
    for (const pts of tracksPts) {
      if (tracePolyline(ctx, pts, camBx, camBy, camZ)) ctx.stroke();
    }
    // Crisp translucent white (or per-trip color in multi-color mode) core
    ctx.lineWidth = width;
    if (colors && this.theme.palette) {
      for (let i = 0; i < tracksPts.length; i++) {
        ctx.strokeStyle = hexToRgba(colors[i] || '#FFFFFF', Math.min(0.95, alpha * 1.15));
        if (tracePolyline(ctx, tracksPts[i], camBx, camBy, camZ)) ctx.stroke();
      }
    } else {
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      for (const pts of tracksPts) {
        if (tracePolyline(ctx, pts, camBx, camBy, camZ)) ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawActiveTrail(ctx, pts, camBx, camBy, camZ, glowStrength = 1, customColor = null) {
    if (pts.length < 2) return;
    const strokeAccent = customColor || this.theme.accent;
    const glowColor = customColor ? hexToRgba(customColor, 0.88) : this.theme.glow;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dark grounding shadow
    ctx.strokeStyle = 'rgba(8, 8, 12, 0.28)';
    ctx.lineWidth = 10;
    if (tracePolyline(ctx, pts, camBx, camBy, camZ)) ctx.stroke();

    // Soft outer themed glow
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 22 * glowStrength;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 6.2;
    if (tracePolyline(ctx, pts, camBx, camBy, camZ)) ctx.stroke();

    // Crisp luminous inner filament
    ctx.shadowBlur = 0;
    ctx.strokeStyle = customColor ? 'rgba(255, 255, 255, 0.86)' : this.theme.coreLine;
    ctx.lineWidth = 2.2;
    if (tracePolyline(ctx, pts, camBx, camBy, camZ)) ctx.stroke();

    ctx.restore();
  }

  _drawHeatmap(ctx, camBx, camBy, camZ, strength) {
    if (strength <= 0.01) return;
    const hc = this._heatCtx;
    const hw = this._heatCanvas.width;
    const hh = this._heatCanvas.height;
    hc.clearRect(0, 0, hw, hh);
    hc.save();
    hc.lineCap = 'round';
    hc.lineJoin = 'round';
    hc.filter = 'blur(6px)';
    const bpp = Math.pow(2, BASE_Z - camZ);
    hc.lineWidth = 5.5;
    if (this.theme.palette) {
      for (let ti = 0; ti < this.trips.length; ti++) {
        const m = this.trips[ti].measured;
        if (m.pts.length < 2) continue;
        hc.strokeStyle = hexToRgba(this.trips[ti].color, 0.44);
        hc.beginPath();
        hc.moveTo(((m.pts[0][0] - camBx) / bpp + REEL_W / 2) / 4, ((m.pts[0][1] - camBy) / bpp + REEL_H / 2) / 4);
        for (let i = 1; i < m.pts.length; i++) {
          hc.lineTo(((m.pts[i][0] - camBx) / bpp + REEL_W / 2) / 4, ((m.pts[i][1] - camBy) / bpp + REEL_H / 2) / 4);
        }
        hc.stroke();
      }
    } else {
      hc.strokeStyle = this.theme.heat;
      for (const m of this.allMeasuredTracks) {
        if (m.pts.length < 2) continue;
        hc.beginPath();
        hc.moveTo(((m.pts[0][0] - camBx) / bpp + REEL_W / 2) / 4, ((m.pts[0][1] - camBy) / bpp + REEL_H / 2) / 4);
        for (let i = 1; i < m.pts.length; i++) {
          hc.lineTo(((m.pts[i][0] - camBx) / bpp + REEL_W / 2) / 4, ((m.pts[i][1] - camBy) / bpp + REEL_H / 2) / 4);
        }
        hc.stroke();
      }
    }
    hc.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85 * strength;
    ctx.drawImage(this._heatCanvas, 0, 0, REEL_W, REEL_H);
    ctx.drawImage(this._heatCanvas, 0, 0, REEL_W, REEL_H);
    ctx.restore();
  }

  _drawHeadDot(ctx, sx, sy, pulse = 0, scale = 1, alpha = 1, customColor = null) {
    if (alpha <= 0.01 || sx < -60 || sx > REEL_W + 60 || sy < -60 || sy > REEL_H + 60) return;
    const dotAccent = customColor || this.theme.accent;
    ctx.save();
    ctx.globalAlpha = alpha;
    const rad = (34 + 8 * Math.sin(pulse)) * scale;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
    g.addColorStop(0, customColor ? 'rgba(255, 255, 255, 0.92)' : this.theme.haloCore);
    g.addColorStop(0.4, customColor ? hexToRgba(customColor, 0.45) : this.theme.haloMid);
    g.addColorStop(1, customColor ? hexToRgba(customColor, 0) : this.theme.haloOuter);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = dotAccent;
    ctx.beginPath();
    ctx.arc(sx, sy, 10.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, 2.8 * scale);
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(sx, sy, 4.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawPinAndLabel(ctx, sx, sy, label, alpha = 1, rippleT = null, isPrimary = true, offX = 0, offY = -36, align = 'center', customColor = null) {
    if (alpha <= 0.01) return;
    const pinAccent = customColor || this.theme.accent;
    ctx.save();
    ctx.globalAlpha = alpha;

    if (rippleT !== null && rippleT >= 0 && rippleT <= 1) {
      const rr = 10 + 52 * easeOutCubic(rippleT);
      ctx.save();
      ctx.globalAlpha = alpha * Math.pow(1 - rippleT, 1.6) * 0.85;
      ctx.strokeStyle = isPrimary ? pinAccent : '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, sy, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const r = isPrimary ? 8.5 : 5.5;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.arc(sx, sy, r + 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isPrimary ? pinAccent : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    if (label && label.trim()) {
      const txt = label.trim().toUpperCase();
      const maxChars = isPrimary ? 26 : 22;
      const dispTxt = txt.length > maxChars ? txt.slice(0, maxChars - 1) + '…' : txt;
      ctx.font = `${isPrimary ? 700 : 600} ${isPrimary ? 22 : 17}px ${FONT_UI}`;
      const tracking = isPrimary ? (dispTxt.length > 16 ? 1.6 : 2.5) : (dispTxt.length > 14 ? 1.3 : 2.0);
      const chars = Array.from(dispTxt);
      const tw = chars.reduce((s, c) => s + ctx.measureText(c).width, 0) + tracking * Math.max(0, chars.length - 1);
      const padX = isPrimary ? 18 : 13;
      const padY = isPrimary ? 10 : 7;
      const rw = tw + padX * 2;
      const rh = (isPrimary ? 22 : 17) + padY * 2;

      let lx = sx + offX - rw / 2;
      if (align === 'left') lx = sx + offX;
      else if (align === 'right') lx = sx + offX - rw;
      let ly = sy + offY - rh / 2;

      lx = Math.max(24, Math.min(REEL_W - rw - 24, lx));
      ly = Math.max(170, Math.min(REEL_H - rh - 340, ly));

      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      roundRectPath(ctx, lx, ly, rw, rh, rh / 2);
      ctx.fillStyle = isPrimary ? 'rgba(10, 14, 18, 0.76)' : 'rgba(10, 14, 18, 0.70)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 1;
      ctx.strokeStyle = isPrimary ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.24)';
      ctx.stroke();

      ctx.fillStyle = isPrimary ? '#FFFFFF' : 'rgba(242,245,248,0.92)';
      ctx.textBaseline = 'middle';
      drawTrackedText(ctx, dispTxt, lx + rw / 2, ly + rh / 2 + 1, tracking, 'center');
    }
    ctx.restore();
  }

  _drawTripHud(ctx, tripNum, total, dateLabel, alpha, customColor = null, mode = '') {
    if (alpha <= 0.01) return;
    const modeLabel = mode ? MODE_LABELS[mode] || '' : '';
    ctx.save();
    ctx.globalAlpha = alpha;
    const accent = customColor || this.theme.accent;
    const x = 64, y = 198, h = 98;
    const baseW = 312;
    let badgeW = 0;
    if (modeLabel) {
      ctx.font = `700 15px ${FONT_UI}`;
      badgeW = Math.ceil(ctx.measureText(modeLabel).width + 48 + modeLabel.length * 1.4);
    }
    const w = modeLabel ? Math.max(baseW, 250 + badgeW) : baseW;
    roundRectPath(ctx, x, y, w, h, 24);
    ctx.fillStyle = 'rgba(10, 14, 18, 0.72)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x + 30, y + 32, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.textBaseline = 'middle';
    ctx.font = `700 18px ${FONT_UI}`;
    ctx.fillStyle = 'rgba(235,240,245,0.88)';
    drawTrackedText(ctx, `${this.data.year}  ·  ${String(tripNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, x + 46, y + 33, 2.4, 'left');

    ctx.font = `700 33px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#FFFFFF';
    drawTrackedText(ctx, dateLabel, x + 24, y + 68, 1.5, 'left');

    if (modeLabel) {
      const bx = x + w - badgeW - 18;
      const by = y + 48;
      const bh = 32;
      roundRectPath(ctx, bx, by, badgeW, bh, 16);
      ctx.fillStyle = hexToRgba(accent, 0.18);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = hexToRgba(accent, 0.62);
      ctx.stroke();
      drawModeIcon(ctx, mode, bx + 18, by + bh / 2, 18, '#FFFFFF', 0);
      ctx.font = `700 15px ${FONT_UI}`;
      ctx.fillStyle = 'rgba(248, 251, 255, 0.96)';
      drawTrackedText(ctx, modeLabel, bx + 33, by + bh / 2 + 1, 1.4, 'left');
    }
    ctx.restore();
  }

  _drawOdometer(ctx, currentKm, progFrac, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const kmStr = Math.round(currentKm).toLocaleString('en-US');
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 14;

    ctx.font = `700 68px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(kmStr, 70, 1446);
    const numW = ctx.measureText(kmStr).width;

    ctx.font = `600 28px ${FONT_DISPLAY}`;
    ctx.fillStyle = this.theme.accent;
    ctx.fillText('KM', 70 + numW + 10, 1458);

    ctx.font = `600 18px ${FONT_UI}`;
    ctx.fillStyle = 'rgba(235,240,245,0.84)';
    drawTrackedText(ctx, 'OUTSTATION DISTANCE', 72, 1492, 3.5, 'left');

    ctx.shadowBlur = 0;
    const px0 = 70, px1 = 880, py = 1528;
    roundRectPath(ctx, px0, py - 2, px1 - px0, 4, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fill();

    const curX = px0 + (px1 - px0) * clamp01(progFrac);
    if (curX > px0 + 2) {
      roundRectPath(ctx, px0, py - 2, curX - px0, 4, 2);
      ctx.fillStyle = this.theme.accent;
      ctx.fill();
    }
    for (const mf of this.tripMarksFrac) {
      const mx = px0 + (px1 - px0) * mf;
      ctx.fillStyle = mf <= progFrac + 0.001 ? this.theme.accent : 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(mx, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderFrame(ctx, tSec) {
    const cam = this._getCamera(tSec);
    const [camBx, camBy, camZ] = cam;

    // 1. Satellite mosaic viewport with selected theme color grading
    this.tiles.drawViewport(ctx, camBx, camBy, camZ, REEL_W, REEL_H, this.theme.mapFilter);

    // 2. Subtle vignette & top/bottom atmospheric scrims
    ctx.drawImage(this._vigCanvas, 0, 0);

    // ---------- INTRO ----------
    if (tSec < this.introEnd) {
      const iu = tSec / Math.max(0.1, this.introEnd);
      if (iu > 0.52) {
        const bp = toScreen(this.homeMerc, camBx, camBy, camZ);
        const ba = smoothstep((iu - 0.52) / 0.26);
        this._drawPinAndLabel(ctx, bp[0], bp[1], this.data.homeCity, ba, (iu - 0.52) / 0.36, false, 0, 34, 'center');
      }
      const aIn = easeOutCubic(clamp01((iu - 0.06) / 0.20));
      const aOut = 1 - easeInOutCubic(clamp01((iu - 0.80) / 0.19));
      const ta = aIn * aOut;
      if (ta > 0.01) {
        ctx.save();
        ctx.globalAlpha = ta;
        const yRise = (1 - aIn) * 24;
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.72)';
        ctx.shadowBlur = 32;

        ctx.font = `700 192px ${FONT_DISPLAY}`;
        ctx.fillStyle = '#FFFFFF';
        drawTrackedText(ctx, this.data.year, REEL_W / 2, 875 + yRise, 18, 'center');

        ctx.shadowBlur = 0;
        roundRectPath(ctx, REEL_W / 2 - 58, 952 + yRise, 116, 5, 3);
        ctx.fillStyle = this.theme.accent;
        ctx.fill();

        ctx.shadowColor = 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = 22;
        ctx.font = `600 38px ${FONT_DISPLAY}`;
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        drawTrackedText(ctx, 'YEAR IN MOTION', REEL_W / 2, 1004 + yRise, 11, 'center');

        if (this.data.regionLabel) {
          ctx.font = `600 22px ${FONT_UI}`;
          ctx.fillStyle = 'rgba(240,244,248,0.88)';
          drawTrackedText(ctx, this.data.regionLabel, REEL_W / 2, 1084 + yRise, 6, 'center');
        }
        ctx.restore();
      }
      return;
    }

    // ---------- TRIPS FLY-THROUGH ----------
    if (tSec < this.tripsEnd) {
      let activeIdx = this.trips.length - 1;
      for (let i = 0; i < this.trips.length; i++) {
        if (tSec <= this.trips[i].t1) {
          activeIdx = i;
          break;
        }
      }

      if (activeIdx > 0) {
        const compTrips = this.trips.slice(0, activeIdx);
        const compPts = compTrips.map((t) => t.measured.pts);
        const compColors = this.theme.palette ? compTrips.map((t) => t.color) : null;
        this._drawCompletedTrails(ctx, compPts, camBx, camBy, camZ, 0.58, 2.8, compColors);
      }

      const tr = this.trips[activeIdx];
      const u = clamp01((tSec - tr.t0) / (tr.t1 - tr.t0));
      const drawU = smoothstep((u - 0.06) / 0.82);
      const { sub, head } = sliceTrack(tr.measured, drawU * tr.measured.total);
      const tc = this.theme.palette ? tr.color : null;

      const bp = toScreen(this.homeMerc, camBx, camBy, camZ);
      this._drawPinAndLabel(ctx, bp[0], bp[1], this.data.homeCity, 0.88, null, false, 14, 30, 'left');

      const glowFade = 1 - smoothstep((u - 0.88) / 0.12) * 0.45;
      this._drawActiveTrail(ctx, sub, camBx, camBy, camZ, glowFade, tc);

      if (drawU < 0.995) {
        const hp = toScreen(head, camBx, camBy, camZ);
        if (tr.mode && MODE_LABELS[tr.mode]) {
          // Draw crisp glowing circular badge with vector transport icon!
          let angle = 0;
          if (tr.mode === 'flight' && sub.length >= 2) {
            const pPrev = toScreen(sub[Math.max(0, sub.length - 3)], camBx, camBy, camZ);
            const dx = hp[0] - pPrev[0];
            const dy = hp[1] - pPrev[1];
            if (Math.hypot(dx, dy) > 0.5) angle = Math.atan2(dy, dx);
          }
          const badgeColor = tc || this.theme.accent;
          ctx.save();
          const pulseR = 38 + 8 * Math.sin(tSec * 8);
          const g = ctx.createRadialGradient(hp[0], hp[1], 0, hp[0], hp[1], pulseR);
          g.addColorStop(0, 'rgba(255,255,255,0.52)');
          g.addColorStop(0.45, hexToRgba(badgeColor, 0.42));
          g.addColorStop(1, hexToRgba(badgeColor, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(hp[0], hp[1], pulseR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(10, 14, 18, 0.90)';
          ctx.beginPath();
          ctx.arc(hp[0], hp[1], 21, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = badgeColor;
          ctx.stroke();

          drawModeIcon(ctx, tr.mode, hp[0], hp[1], 22, '#FFFFFF', angle);
          ctx.restore();
        } else {
          this._drawHeadDot(ctx, hp[0], hp[1], tSec * 8, 1.0, 1.0, tc);
        }
      }

      const pinIn = smoothstep((u - 0.24) / 0.16);
      const pinOut = 1 - smoothstep((u - 0.88) / 0.12);
      const dp = toScreen(tr.destMerc, camBx, camBy, camZ);
      const ripple = u >= 0.28 ? clamp01((u - 0.28) / 0.36) : null;
      const offX = dp[0] < 320 ? 18 : dp[0] > REEL_W - 280 ? -18 : 0;
      const align = dp[0] < 320 ? 'left' : dp[0] > REEL_W - 280 ? 'right' : 'center';
      this._drawPinAndLabel(ctx, dp[0], dp[1], tr.city, pinIn * pinOut, ripple, true, offX, -36, align, tc);

      // Secondary stops
      tr.secMerc.forEach((sec, si) => {
        const sa = smoothstep((u - (0.34 + 0.08 * si)) / 0.14) * (1 - smoothstep((u - 0.84) / 0.12));
        if (sa > 0.02) {
          const sp = toScreen(sec.merc, camBx, camBy, camZ);
          this._drawPinAndLabel(ctx, sp[0], sp[1], sec.name, sa * 0.95, null, false, si === 0 ? 18 : 0, si === 0 ? 24 : 32, si === 0 ? 'left' : 'center');
        }
      });

      const ha = smoothstep(u / 0.10) * (1 - smoothstep((u - 0.93) / 0.07));
      this._drawTripHud(ctx, tr.id, this.trips.length, tr.dateLabel, ha, tc, tr.mode || '');

      const curKm = lerp(tr.kmBefore, tr.kmAfter, drawU) * this.kmScale;
      const yrFrac = (tSec - this.introEnd) / Math.max(0.1, this.tripsEnd - this.introEnd);
      this._drawOdometer(ctx, curKm, yrFrac, smoothstep((tSec - this.introEnd) / 0.5));
      return;
    }

    // ---------- ALL ROUTES & HEATMAP ----------
    if (tSec < this.heatmapEnd) {
      const u = (tSec - this.tripsEnd) / (this.heatmapEnd - this.tripsEnd);
      const hIn = smoothstep((u - 0.12) / 0.30);
      const allColors = this.theme.palette ? this.trips.map((t) => t.color) : null;
      this._drawHeatmap(ctx, camBx, camBy, camZ, hIn * 0.95);
      this._drawCompletedTrails(
        ctx,
        this.theme.palette ? this.trips.map((t) => t.measured.pts) : this.allMeasuredTracks.map((m) => m.pts),
        camBx,
        camBy,
        camZ,
        0.68,
        2.8,
        allColors
      );

      // Subtle glowing firefly sparks sweeping along corridors
      const pulseU = (tSec * 0.30) % 1;
      for (let i = 0; i < this.trips.length; i++) {
        const pu = (pulseU + i * 0.13) % 1;
        const { head } = sliceTrack(this.trips[i].measured, pu * this.trips[i].measured.total);
        const pp = toScreen(head, camBx, camBy, camZ);
        this._drawHeadDot(ctx, pp[0], pp[1], tSec * 5 + i, 0.48, 0.72, this.theme.palette ? this.trips[i].color : null);
      }

      const pinA = smoothstep((u - 0.18) / 0.22);
      for (const ov of this.overviewPins) {
        const pp = toScreen(ov.merc, camBx, camBy, camZ);
        const offY = ov.isPrimary ? -36 : 36;
        this._drawPinAndLabel(ctx, pp[0], pp[1], ov.name, pinA, u >= 0.22 ? (u - 0.22) / 0.35 : null, ov.isPrimary, 0, offY, 'center', this.theme.palette ? ov.color : null);
      }

      // Header
      const hdA = easeOutCubic(clamp01((u - 0.08) / 0.18)) * (1 - smoothstep((u - 0.88) / 0.12));
      if (hdA > 0.01) {
        ctx.save();
        ctx.globalAlpha = hdA;
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.68)';
        ctx.shadowBlur = 20;

        ctx.font = `700 22px ${FONT_UI}`;
        ctx.fillStyle = this.theme.accent;
        drawTrackedText(ctx, `${this.data.year}  ·  FULL MAP`, REEL_W / 2, 238, 6, 'center');

        ctx.font = `700 62px ${FONT_DISPLAY}`;
        ctx.fillStyle = '#FFFFFF';
        drawTrackedText(ctx, `ALL ${this.data.outstationTrips} ROUTES`, REEL_W / 2, 298, 7, 'center');

        ctx.font = `600 23px ${FONT_UI}`;
        ctx.fillStyle = 'rgba(238,242,246,0.9)';
        drawTrackedText(ctx, `${this.data.outstationDays} DAYS ON THE ROAD`, REEL_W / 2, 352, 5, 'center');
        ctx.restore();
      }

      this._drawOdometer(ctx, this.data.outstationKm, 1, 1 - smoothstep((u - 0.82) / 0.18));
      return;
    }

    // ---------- OUTRO STATS CARD (FROSTED GLASS) ----------
    const u = (tSec - this.heatmapEnd) / Math.max(0.1, this.totalDuration - this.heatmapEnd);
    const dim = smoothstep(u / 0.20);
    this._drawHeatmap(ctx, camBx, camBy, camZ, 0.72 * (1 - 0.35 * dim));
    this._drawCompletedTrails(
      ctx,
      this.theme.palette ? this.trips.map((t) => t.measured.pts) : this.allMeasuredTracks.map((m) => m.pts),
      camBx,
      camBy,
      camZ,
      0.52 * (1 - 0.30 * dim),
      2.4,
      this.theme.palette ? this.trips.map((t) => t.color) : null
    );

    ctx.fillStyle = `rgba(${this.theme.dimTint}, ${(0.42 * dim).toFixed(3)})`;
    ctx.fillRect(0, 0, REEL_W, REEL_H);

    const ca = easeOutCubic(clamp01((u - 0.08) / 0.18));
    if (ca > 0.01) {
      const cw = 868, ch = 828;
      const cx = (REEL_W - cw) / 2;
      const cy = 486 + (1 - ca) * 26;

      // Capture & blur the canvas pixels right behind the frosted card
      this._blurCtx.clearRect(0, 0, this._blurCanvas.width, this._blurCanvas.height);
      this._blurCtx.filter = 'blur(12px)';
      this._blurCtx.drawImage(ctx.canvas, cx, cy, cw, ch, 0, 0, this._blurCanvas.width, this._blurCanvas.height);
      this._blurCtx.filter = 'none';

      ctx.save();
      ctx.globalAlpha = ca;
      roundRectPath(ctx, cx, cy, cw, ch, 42);
      ctx.save();
      ctx.clip();
      ctx.drawImage(this._blurCanvas, cx, cy, cw, ch);
      ctx.fillStyle = this.theme.cardFill;
      ctx.fillRect(cx, cy, cw, ch);
      ctx.restore();

      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.font = `700 24px ${FONT_UI}`;
      ctx.fillStyle = this.theme.accent;
      drawTrackedText(ctx, `${this.data.year}  ·  YEAR IN REVIEW`, REEL_W / 2, cy + 94, 7, 'center');

      const countU = easeOutCubic(clamp01((u - 0.08) / 0.32));
      const dispKm = Math.round(this.data.outstationKm * countU).toLocaleString('en-US');
      const heroSize = dispKm.length >= 7 ? 128 : dispKm.length >= 6 ? 144 : 162;
      ctx.font = `700 ${heroSize}px ${FONT_DISPLAY}`;
      const numW = ctx.measureText(dispKm).width;
      ctx.font = `600 42px ${FONT_DISPLAY}`;
      const unitW = ctx.measureText(' KM').width;
      const sx = REEL_W / 2 - (numW + unitW) / 2;

      ctx.textAlign = 'left';
      ctx.font = `700 ${heroSize}px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(dispKm, sx, cy + 250);
      ctx.font = `600 42px ${FONT_DISPLAY}`;
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText(' KM', sx + numW + 2, cy + 280);

      ctx.font = `600 22px ${FONT_UI}`;
      ctx.fillStyle = 'rgba(220,226,234,0.84)';
      drawTrackedText(ctx, 'OUTSTATION DISTANCE', REEL_W / 2, cy + 356, 7, 'center');

      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + 104, cy + 418);
      ctx.lineTo(cx + cw - 104, cy + 418);
      ctx.stroke();

      const stats = [
        [String(this.data.outstationTrips), 'TRIPS'],
        [String(this.data.outstationDays), 'TRAVEL DAYS'],
        [String(Math.round(this.data.maxDistKm)), 'MAX KM AWAY'],
      ];
      const xs = [cx + cw * 0.22, cx + cw * 0.5, cx + cw * 0.78];
      stats.forEach(([val, lbl], i) => {
        ctx.font = `700 66px ${FONT_DISPLAY}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(val, xs[i], cy + 498);
        ctx.font = `600 18px ${FONT_UI}`;
        ctx.fillStyle = 'rgba(205,214,224,0.82)';
        drawTrackedText(ctx, lbl, xs[i], cy + 558, 3, 'center');
      });

      const badgeLabel = `FULL YEAR TOTAL  ·  ${this.data.fullYearKm.toLocaleString('en-US')} KM`;
      ctx.font = `700 22px ${FONT_UI}`;
      const badgeTextW = Array.from(badgeLabel).reduce((s, c) => s + ctx.measureText(c).width, 0) + 3 * Math.max(0, badgeLabel.length - 1);
      const bw = Math.min(cw - 88, Math.max(540, badgeTextW + 76));
      const bh = 62;
      const bx = REEL_W / 2 - bw / 2;
      const by = cy + 628;
      roundRectPath(ctx, bx, by, bw, bh, 31);
      ctx.fillStyle = this.theme.badgeFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = this.theme.badgeStroke;
      ctx.stroke();

      ctx.fillStyle = this.theme.badgeText;
      drawTrackedText(ctx, badgeLabel, REEL_W / 2, by + bh / 2 + 1, 3, 'center');

      ctx.font = `600 23px ${FONT_DISPLAY}`;
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      drawTrackedText(ctx, 'YEAR IN MOTION', REEL_W / 2, cy + 758, 9, 'center');
      ctx.restore();
    }

    // Graceful fade out
    const endFade = smoothstep((tSec - (this.totalDuration - 0.7)) / 0.7);
    if (endFade > 0.001) {
      ctx.fillStyle = `rgba(0,0,0,${endFade.toFixed(3)})`;
      ctx.fillRect(0, 0, REEL_W, REEL_H);
    }
  }
}
