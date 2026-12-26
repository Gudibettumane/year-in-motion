// Worldwide CORS-safe Esri World Imagery satellite tile manager.
// Dynamically calculates optimal tile coverage for ANY region on Earth.

const ESRI_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export const BASE_Z = 12;

export function latLonToMerc(lat, lon, z = BASE_Z) {
  const n = 256 * Math.pow(2, z);
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const x = ((lon + 180) / 360) * n;
  const lr = (clamped * Math.PI) / 180;
  const y = ((1 - Math.asinh(Math.tan(lr)) / Math.PI) / 2) * n;
  return [x, y];
}

function latLonToTile(lat, lon, z) {
  const n = Math.pow(2, z);
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const x = Math.floor(((lon + 180) / 360) * n);
  const lr = (clamped * Math.PI) / 180;
  const y = Math.floor(((1 - Math.asinh(Math.tan(lr)) / Math.PI) / 2) * n);
  return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
}

function boundsToTiles(latMin, latMax, lonMin, lonMax, z) {
  const [x0, y0] = latLonToTile(latMax, lonMin, z);
  const [x1, y1] = latLonToTile(latMin, lonMax, z);
  const list = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      list.push([z, x, y]);
    }
  }
  return list;
}

export class TileManager {
  constructor() {
    this.cache = new Map(); // "z/x/y" -> ImageBitmap | null
    this.loadedZooms = [];
  }

  clear() {
    for (const bmp of this.cache.values()) {
      if (bmp && typeof bmp.close === 'function') bmp.close();
    }
    this.cache.clear();
    this.loadedZooms = [];
  }

  async _fetchOne(z, x, y, signal) {
    const key = `${z}/${x}/${y}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const url = ESRI_URL.replace('{z}', z).replace('{y}', y).replace('{x}', x);
    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      // Combine caller cancel signal with a 12s per-tile timeout so hung requests never stall forever
      const reqCtrl = new AbortController();
      const timer = setTimeout(() => reqCtrl.abort(), 12000);
      const onOuterAbort = () => reqCtrl.abort();
      signal?.addEventListener('abort', onOuterAbort, { once: true });
      try {
        const r = await fetch(url, { mode: 'cors', signal: reqCtrl.signal });
        if (r.ok) {
          const blob = await r.blob();
          const bmp = await createImageBitmap(blob);
          this.cache.set(key, bmp);
          return bmp;
        }
      } catch (e) {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onOuterAbort);
      }
      await new Promise((res) => setTimeout(res, 250 * (attempt + 1)));
    }
    this.cache.set(key, null);
    return null;
  }

  async _fetchBatch(coords, onProgress, signal, concurrency = 10) {
    let done = 0;
    const total = coords.length;
    let idx = 0;

    async function worker(self) {
      while (idx < total) {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
        const c = coords[idx++];
        await self._fetchOne(c[0], c[1], c[2], signal);
        done++;
        onProgress?.(done, total);
      }
    }

    const workers = [];
    for (let w = 0; w < Math.min(concurrency, total); w++) {
      workers.push(worker(this));
    }
    await Promise.all(workers);
  }

  /**
   * Computes & downloads optimal 3-tier satellite coverage for a user's year trips.
   * Safe worldwide (caps tile count smoothly so it never hammers the tile server).
   */
  async preloadForYear(yearData, onStatus, signal) {
    // Overall bbox of all trips
    let latMin = 90,
      latMax = -90,
      lonMin = 180,
      lonMax = -180;
    for (const tr of yearData.allTracks) {
      for (const [lat, lon] of tr) {
        if (lat < latMin) latMin = lat;
        if (lat > latMax) latMax = lat;
        if (lon < lonMin) lonMin = lon;
        if (lon > lonMax) lonMax = lon;
      }
    }

    // Compute ideal overview zoom fitting 9:16 canvas (1080x1920)
    const [mx0, my0] = latLonToMerc(latMax, lonMin, BASE_Z);
    const [mx1, my1] = latLonToMerc(latMin, lonMax, BASE_Z);
    const bw = Math.max(400, mx1 - mx0);
    const bh = Math.max(400, my1 - my0);
    const bpp = Math.max(bw / 820, bh / 1140);
    const fullZoom = BASE_Z - Math.log2(bpp);

    const zOverview = Math.max(3, Math.min(9, Math.floor(fullZoom)));
    const zWide = Math.max(2, zOverview - 2);
    const zMid = Math.max(zWide + 1, Math.min(10, Math.round(fullZoom + 0.6)));
    const zDetail = Math.min(11, zMid + 1);

    // Compute exact 9:16 Mercator viewport at introStartCam so the intro NEVER shows black edges!
    const introZ = Math.max(2.1, fullZoom - 2.3);
    const introBpp = Math.pow(2, BASE_Z - introZ);
    const cxMerc = (mx0 + mx1) / 2;
    const cyMerc = (my0 + my1) / 2;
    const zWideSafe = Math.max(2, Math.min(zWide, Math.floor(introZ)));
    const wideScale = Math.pow(2, BASE_Z - zWideSafe);
    const wideTilePx = 256 * wideScale;
    const nWide = Math.pow(2, zWideSafe);
    const wx0 = Math.max(0, Math.floor((cxMerc - 540 * introBpp) / wideTilePx) - 1);
    const wx1 = Math.min(nWide - 1, Math.floor((cxMerc + 540 * introBpp) / wideTilePx) + 1);
    const wy0 = Math.max(0, Math.floor((cyMerc - 960 * introBpp) / wideTilePx) - 1);
    const wy1 = Math.min(nWide - 1, Math.floor((cyMerc + 960 * introBpp) / wideTilePx) + 1);

    const latPadMid = Math.max(1.1, (latMax - latMin) * 0.45);
    const lonPadMid = Math.max(1.1, (lonMax - lonMin) * 0.45);

    const tileSet = new Map();
    const addTiles = (list) => {
      for (const t of list) tileSet.set(`${t[0]}/${t[1]}/${t[2]}`, t);
    };

    // Tier 1: Exact full 9:16 intro viewport coverage (+1 tile margin on every side)
    for (let y = wy0; y <= wy1; y++) {
      for (let x = wx0; x <= wx1; x++) {
        tileSet.set(`${zWideSafe}/${x}/${y}`, [zWideSafe, x, y]);
      }
    }
    // Also cover full-year overview bounds at zOverview (prevents gaps during pull-backs)
    addTiles(
      boundsToTiles(latMin - Math.max(2.5, (latMax - latMin) * 0.7), latMax + Math.max(2.5, (latMax - latMin) * 0.7), lonMin - Math.max(2.5, (lonMax - lonMin) * 0.7), lonMax + Math.max(2.5, (lonMax - lonMin) * 0.7), zOverview)
    );
    // Tier 2: Main regional view
    const midTiles = boundsToTiles(latMin - latPadMid, latMax + latPadMid, lonMin - lonPadMid, lonMax + lonPadMid, zMid);
    if (midTiles.length <= 260) {
      addTiles(midTiles);
    } else {
      addTiles(boundsToTiles(latMin - latPadMid * 0.5, latMax + latPadMid * 0.5, lonMin - lonPadMid * 0.5, lonMax + lonPadMid * 0.5, zMid - 1));
    }

    // Tier 3: Detail patches around unique spotlight destinations (small boxes, max ~180 tiles total)
    let detailBudget = 180;
    const seenDest = new Set();
    for (const tr of yearData.trips) {
      const key = `${Math.round(tr.destLat * 2)},${Math.round(tr.destLon * 2)}`;
      if (seenDest.has(key) || detailBudget <= 0) continue;
      seenDest.add(key);
      const pad = zDetail >= 11 ? 0.55 : 0.9;
      const patch = boundsToTiles(tr.destLat - pad, tr.destLat + pad, tr.destLon - pad, tr.destLon + pad, zDetail);
      if (patch.length <= detailBudget) {
        addTiles(patch);
        detailBudget -= patch.length;
      }
    }
    // Also add subtle patch around public home anchor
    const hp = boundsToTiles(
      yearData.homeCenter[0] - 0.5,
      yearData.homeCenter[0] + 0.5,
      yearData.homeCenter[1] - 0.5,
      yearData.homeCenter[1] + 0.5,
      zDetail
    );
    if (hp.length <= 49) addTiles(hp);

    const coords = Array.from(tileSet.values());
    this.loadedZooms = Array.from(new Set(coords.map((c) => c[0]))).sort((a, b) => a - b);

    await this._fetchBatch(
      coords,
      (done, total) => onStatus?.(`Loading satellite imagery (${done}/${total} tiles)…`, done / total),
      signal,
      10
    );

    return { zWide, zMid, zDetail, fullZoom };
  }

  /**
   * Draws all loaded tiles intersecting the current camera viewport in zoom order
   * (coarse fallback underneath, sharper tiles seamlessly layered on top).
   */
  drawViewport(ctx, camBx, camBy, viewZoom, width, height, mapFilter = 'contrast(1.06) saturate(1.18) brightness(0.95)') {
    const bpp = Math.pow(2, BASE_Z - viewZoom);
    const vx0 = camBx - (width / 2) * bpp;
    const vy0 = camBy - (height / 2) * bpp;
    const vx1 = camBx + (width / 2) * bpp;
    const vy1 = camBy + (height / 2) * bpp;

    ctx.fillStyle = '#0d1312';
    ctx.fillRect(0, 0, width, height);

    // Theme-aware GPU-accelerated satellite color grading!
    ctx.save();
    ctx.filter = mapFilter;

    for (const z of this.loadedZooms) {
      // Skip ultra-coarse zooms once much sharper layers cover the view, or ultra-fine when zoomed way out
      if (z > viewZoom + 1.25) continue;
      const scaleToBase = Math.pow(2, BASE_Z - z);
      const tileBaseSize = 256 * scaleToBase;
      const n = Math.pow(2, z);
      const x0 = Math.max(0, Math.floor(vx0 / tileBaseSize));
      const x1 = Math.min(n - 1, Math.floor(vx1 / tileBaseSize));
      const y0 = Math.max(0, Math.floor(vy0 / tileBaseSize));
      const y1 = Math.min(n - 1, Math.floor(vy1 / tileBaseSize));

      const screenTileSize = tileBaseSize / bpp;
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const bmp = this.cache.get(`${z}/${tx}/${ty}`);
          if (!bmp) continue;
          const sx = (tx * tileBaseSize - vx0) / bpp;
          const sy = (ty * tileBaseSize - vy0) / bpp;
          // +0.6px overlap eliminates sub-pixel hairline gaps between adjacent tiles
          ctx.drawImage(bmp, sx, sy, screenTileSize + 0.6, screenTileSize + 0.6);
        }
      }
    }

    ctx.restore();
  }
}
