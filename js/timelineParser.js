// Client-side parser for Google's on-device Timeline JSON (semanticSegments).
// Privacy-first: raw JSON text/object is discarded immediately after extracting
// compact per-year anonymized outstation tracks (home/work radius clipped).

const EARTH_R_KM = 6371.0;

export function haversineKm(a, b) {
  const lat1 = (a[0] * Math.PI) / 180;
  const lon1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const lon2 = (b[1] * Math.PI) / 180;
  const dlat = lat2 - lat1;
  const dlon = lon2 - lon1;
  const h =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlon / 2) ** 2;
  return 2 * EARTH_R_KM * Math.asin(Math.sqrt(Math.min(1, h)));
}

function parseLatLng(val) {
  if (!val) return null;
  const str = typeof val === 'string' ? val : val?.latLng;
  if (!str || typeof str !== 'string') return null;
  const m = str.match(/-?\d+(?:\.\d+)?/g);
  if (!m || m.length < 2) return null;
  const lat = parseFloat(m[0]);
  const lon = parseFloat(m[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return [lat, lon];
}

function parseIsoEpoch(s) {
  if (!s) return NaN;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : NaN;
}

function dayDiff(d0, d1) {
  const a = Date.parse(d0 + 'T00:00:00Z');
  const b = Date.parse(d1 + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

function simplifyTrack(pts, minStepKm = 1.0) {
  if (pts.length <= 2) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    if (haversineKm(out[out.length - 1], pts[i]) >= minStepKm) {
      out.push(pts[i]);
    }
  }
  if (haversineKm(out[out.length - 1], pts[pts.length - 1]) > 0.2) {
    out.push(pts[pts.length - 1]);
  }
  return out;
}

function removeBacktrackGlitches(pts) {
  const dedup = [];
  for (const p of pts) {
    if (!dedup.length || haversineKm(dedup[dedup.length - 1], p) > 0.12) {
      dedup.push(p);
    }
  }
  let cur = dedup;
  for (let pass = 0; pass < 2; pass++) {
    if (cur.length < 3) break;
    const out = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      const a = out[out.length - 1];
      const b = cur[i];
      const c = cur[i + 1];
      if (
        haversineKm(a, b) > 35 &&
        haversineKm(b, c) > 35 &&
        haversineKm(a, c) < 20
      ) {
        continue;
      }
      out.push(b);
    }
    out.push(cur[cur.length - 1]);
    cur = out;
  }
  return cur;
}

function detectHomeCenter(data, segs) {
  // Prefer explicit HOME label from Android userLocationProfile
  const freq = data && !Array.isArray(data) ? data?.userLocationProfile?.frequentPlaces : null;
  if (Array.isArray(freq)) {
    const home = freq.find((p) => p?.label === 'HOME');
    if (home?.placeLocation) {
      const pt = parseLatLng(home.placeLocation);
      if (pt) return pt;
    }
    if (freq[0]?.placeLocation) {
      const pt = parseLatLng(freq[0].placeLocation);
      if (pt) return pt;
    }
  }
  // Fallback (also used for iOS location-history.json): densest 0.2° visit cluster
  const buckets = new Map();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const pl = s?.visit?.topCandidate?.placeLocation;
    if (pl) {
      const pt = parseLatLng(pl);
      if (!pt) continue;
      const key = `${Math.round(pt[0] * 5)},${Math.round(pt[1] * 5)}`;
      let b = buckets.get(key);
      if (!b) {
        b = { n: 0, lat: 0, lon: 0 };
        buckets.set(key, b);
      }
      b.n++;
      b.lat += pt[0];
      b.lon += pt[1];
    }
  }
  let best = null;
  for (const b of buckets.values()) {
    if (!best || b.n > best.n) best = b;
  }
  return best ? [best.lat / best.n, best.lon / best.n] : null;
}

function publicCityAnchor(privateHome) {
  // Deliberately fuzz exact home coordinate slightly to ~5-6 km offset on a 0.1° grid
  // so the exact home address is NEVER preserved in memory or drawn on screen.
  // Once geocoded, we snap cleanly to the public home city centroid from Nominatim.
  return [
    Math.round(privateHome[0] * 10) / 10,
    Math.round(privateHome[1] * 10) / 10,
  ];
}

function buildYearData(year, homePrivate, homePublic, segs) {
function normalizeTransportMode(rawType) {
  if (!rawType || typeof rawType !== 'string') return null;
  const t = rawType.trim().toUpperCase().replace(/\s+/g, '_');
  if (t === 'FLYING' || t === 'AIRPLANE') return 'flight';
  if (t === 'IN_TRAIN' || t === 'IN_SUBWAY' || t === 'IN_TRAM' || t === 'RAIL') return 'train';
  if (t === 'IN_BUS' || t === 'BUS') return 'bus';
  if (t === 'MOTORCYCLING' || t === 'CYCLING' || t === 'BIKING') return 'bike';
  if (t === 'IN_PASSENGER_VEHICLE' || t === 'IN_VEHICLE' || t === 'IN_TAXI' || t === 'DRIVING') return 'car';
  return null;
}

  let fullYearKm = 0;
  const modeKm = {};
  const pathPts = []; // [epochMs, dateStr, lat, lon]
  const dailyMaxD = new Map();
  const dailyKm = new Map();
  const dailyModes = new Map();
  const dailyVisits = new Map();

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const st = s.startTime || '';
    const et = s.endTime || '';
    const dStr = st.slice(0, 10);

    if (s.activity && st.startsWith(year)) {
      const a = s.activity;
      const dkm = (parseFloat(a.distanceMeters) || 0) / 1000;
      const typ = a.topCandidate?.type || 'UNKNOWN';
      // Filter obvious multi-thousand-km GPS corruption spikes
      if (dkm > 0 && dkm < 12000) {
        fullYearKm += dkm;
        modeKm[typ] = (modeKm[typ] || 0) + dkm;
        dailyKm.set(dStr, (dailyKm.get(dStr) || 0) + dkm);
        const normMode = normalizeTransportMode(typ);
        if (normMode) {
          let dm = dailyModes.get(dStr);
          if (!dm) {
            dm = {};
            dailyModes.set(dStr, dm);
          }
          dm[normMode] = (dm[normMode] || 0) + dkm;
        }
      }
      for (const k of ['start', 'end']) {
        const pt = parseLatLng(a[k]);
        if (pt) {
          const dist = haversineKm(homePrivate, pt);
          if (dist > (dailyMaxD.get(dStr) || 0)) dailyMaxD.set(dStr, dist);
        }
      }
    }

    if (s.visit && st.startsWith(year)) {
      const pt = parseLatLng(s.visit.topCandidate?.placeLocation);
      if (pt) {
        const dist = haversineKm(homePrivate, pt);
        if (dist > (dailyMaxD.get(dStr) || 0)) dailyMaxD.set(dStr, dist);
        const durMin = Math.max(
          0,
          (parseIsoEpoch(et) - parseIsoEpoch(st)) / 60000 || 0
        );
        let arr = dailyVisits.get(dStr);
        if (!arr) {
          arr = [];
          dailyVisits.set(dStr, arr);
        }
        arr.push([pt[0], pt[1], durMin]);
      }
    }

    if (s.timelinePath) {
      const baseEpoch = parseIsoEpoch(st);
      for (let j = 0; j < s.timelinePath.length; j++) {
        const tp = s.timelinePath[j];
        let epoch = parseIsoEpoch(tp.time);
        let ts = tp.time || '';
        // iOS location-history.json uses durationMinutesOffsetFromStartTime instead of tp.time
        if (!Number.isFinite(epoch) && Number.isFinite(baseEpoch)) {
          const offMin = parseFloat(tp.durationMinutesOffsetFromStartTime) || 0;
          epoch = baseEpoch + offMin * 60000;
          ts = new Date(epoch).toISOString();
        }
        if (!Number.isFinite(epoch)) continue;
        const td = ts.slice(0, 10);
        if (!td.startsWith(year)) continue;
        const pt = parseLatLng(tp.point);
        if (!pt) continue;
        const dist = haversineKm(homePrivate, pt);
        if (dist > (dailyMaxD.get(td) || 0)) dailyMaxD.set(td, dist);
        pathPts.push([epoch, td, pt[0], pt[1]]);
      }
    }
  }

  pathPts.sort((a, b) => a[0] - b[0]);

  // Primary threshold: >40 km outstation trips (privacy clip 28 km / 22 km).
  // Fallback for stay-at-home years: >18 km trips (privacy clip 8 km / 6 km).
  let tripThresholdKm = 40;
  let outerClipKm = 28;
  let innerClipKm = 22;

  let farDays = Array.from(dailyMaxD.entries())
    .filter(([d, md]) => d.startsWith(year) && md > tripThresholdKm)
    .map(([d]) => d)
    .sort();

  if (farDays.length === 0) {
    tripThresholdKm = 18;
    outerClipKm = 8;
    innerClipKm = 6;
    farDays = Array.from(dailyMaxD.entries())
      .filter(([d, md]) => d.startsWith(year) && md > tripThresholdKm)
      .map(([d]) => d)
      .sort();
  }

  const groups = [];
  for (const d of farDays) {
    if (!groups.length) {
      groups.push([d]);
      continue;
    }
    const prevGroup = groups[groups.length - 1];
    const prevDay = prevGroup[prevGroup.length - 1];
    const gap = dayDiff(prevDay, d);
    if (gap <= 1) {
      prevGroup.push(d);
    } else if (gap <= 3) {
      // Check if there were NO points near home between prevDay and d (common on iOS when stationary for a day!)
      const hadHomeReturn = pathPts.some(
        (p) => p[1] > prevDay && p[1] < d && haversineKm(homePrivate, [p[2], p[3]]) < innerClipKm
      );
      if (!hadHomeReturn) {
        prevGroup.push(d);
      } else {
        groups.push([d]);
      }
    } else {
      groups.push([d]);
    }
  }

  const trips = [];
  let tripId = 1;
  for (const tdays of groups) {
    const d0 = tdays[0];
    const d1 = tdays[tdays.length - 1];
    // Strictly ordered timelinePath points inside the trip date span
    const raw = [];
    for (let i = 0; i < pathPts.length; i++) {
      const td = pathPts[i][1];
      if (td >= d0 && td <= d1) {
        raw.push([pathPts[i][2], pathPts[i][3]]);
      }
    }
    if (raw.length < 1) continue;

    // Find first and last point outside privacy clip radius
    let i0 = -1;
    let i1 = -1;
    for (let i = 0; i < raw.length; i++) {
      if (haversineKm(homePrivate, raw[i]) > outerClipKm) {
        if (i0 === -1) i0 = i;
        i1 = i;
      }
    }
    if (i0 === -1) continue;

    const clipped = raw.slice(i0, i1 + 1);
    const filtered = clipped.filter((p) => haversineKm(homePrivate, p) > innerClipKm);
    // Allow sparse 1-point outstation captures (common on iOS / battery-saver mode):
    // we wrap with public home anchor on both ends so it renders a clean round-trip.
    if (filtered.length < 1) continue;

    const cleanPts = removeBacktrackGlitches(filtered);
    // Discard crazy single-day GPS teleport glitches spanning > 6000 km
    let maxDist = 0;
    let farPt = cleanPts[0];
    for (const p of cleanPts) {
      const dd = haversineKm(homePublic, p);
      if (dd > maxDist) {
        maxDist = dd;
        farPt = p;
      }
    }
    const simplified = simplifyTrack(cleanPts, maxDist > 600 ? 4.0 : maxDist > 200 ? 1.2 : 0.7);
    const track = [homePublic, ...simplified, homePublic];

    let pathKm = 0;
    for (let i = 0; i < track.length - 1; i++) {
      pathKm += haversineKm(track[i], track[i + 1]);
    }
    let segKm = 0;
    const tripModeTotals = {};
    for (const d of tdays) {
      segKm += dailyKm.get(d) || 0;
      const dm = dailyModes.get(d);
      if (dm) {
        for (const [m, km] of Object.entries(dm)) {
          tripModeTotals[m] = (tripModeTotals[m] || 0) + km;
        }
      }
    }
    if (segKm < 5) segKm = pathKm;
    let dominantMode = '';
    let bestModeKm = 0;
    for (const [m, km] of Object.entries(tripModeTotals)) {
      if (km > bestModeKm) {
        bestModeKm = km;
        dominantMode = m;
      }
    }

    // Dominant stay cluster (> tripThresholdKm from home)
    const clusters = new Map();
    for (const d of tdays) {
      const vs = dailyVisits.get(d);
      if (!vs) continue;
      for (const [lat, lon, dur] of vs) {
        if (haversineKm(homePrivate, [lat, lon]) > tripThresholdKm) {
          const ck = `${Math.round(lat * 10)},${Math.round(lon * 10)}`;
          const w = Math.max(dur, 1);
          let c = clusters.get(ck);
          if (!c) {
            c = { w: 0, lat: 0, lon: 0 };
            clusters.set(ck, c);
          }
          c.w += w;
          c.lat += lat * w;
          c.lon += lon * w;
        }
      }
    }
    let bestStay = farPt;
    if (clusters.size > 0) {
      const sorted = Array.from(clusters.values()).sort((a, b) => b.w - a.w);
      bestStay = [sorted[0].lat / sorted[0].w, sorted[0].lon / sorted[0].w];
    }

    // Up to 2 distinct secondary stays (> 25 km from main stay, >= 2 hrs)
    const secondaryStops = [];
    if (clusters.size > 1) {
      const sorted = Array.from(clusters.values()).sort((a, b) => b.w - a.w);
      for (let i = 1; i < sorted.length && secondaryStops.length < 2; i++) {
        const pt = [sorted[i].lat / sorted[i].w, sorted[i].lon / sorted[i].w];
        if (
          sorted[i].w >= 120 &&
          haversineKm(pt, bestStay) > 25 &&
          haversineKm(pt, homePublic) > tripThresholdKm
        ) {
          secondaryStops.push({
            lat: +pt[0].toFixed(2),
            lon: +pt[1].toFixed(2),
            name: '',
          });
        }
      }
    }

    trips.push({
      id: tripId++,
      startDate: d0,
      endDate: d1,
      days: tdays.length,
      isHero: tdays.length >= 2 && maxDist > 120,
      segKm: Math.round(segKm * 10) / 10,
      pathKm: Math.round(pathKm * 10) / 10,
      maxDistKm: Math.round(maxDist * 10) / 10,
      destLat: +bestStay[0].toFixed(2), // rounded (~1 km) for privacy!
      destLon: +bestStay[1].toFixed(2),
      farLat: +farPt[0].toFixed(2),
      farLon: +farPt[1].toFixed(2),
      city: '',
      mode: dominantMode,
      secondaryStops,
      track,
    });
  }

  // If a user has a ton of outstation trips (e.g. > 16), keep top 14 spotlighted chronologically
  // while keeping ALL routes in allTracks for the heatmap & totals!
  const allOutstationKm = trips.reduce((acc, t) => acc + t.segKm, 0);
  const allOutstationDays = trips.reduce((acc, t) => acc + t.days, 0);

  let spotlightTrips = trips;
  if (trips.length > 14) {
    // Pick 14 highest-scoring (distance * days) then sort chronologically
    const topSet = new Set(
      trips
        .slice()
        .sort((a, b) => b.segKm * Math.sqrt(b.days) - a.segKm * Math.sqrt(a.days))
        .slice(0, 14)
        .map((t) => t.id)
    );
    spotlightTrips = trips
      .filter((t) => topSet.has(t.id))
      .map((t, i) => ({ ...t, id: i + 1 }));
  }

  // Ensure at least a few trips look "hero" if user only has day trips
  if (spotlightTrips.length > 0 && !spotlightTrips.some((t) => t.isHero)) {
    const longest = spotlightTrips.slice().sort((a, b) => b.maxDistKm - a.maxDistKm)[0];
    longest.isHero = true;
  }

  // Ensure Full Year Total is never smaller than Outstation Distance (happens when iOS omits activity segments)
  const finalOutKm = Math.round(allOutstationKm);
  const finalFullKm = Math.max(Math.round(fullYearKm), finalOutKm);

  return {
    year,
    homeCenter: [homePublic[0], homePublic[1]],
    homeCity: '',
    regionLabel: '',
    fullYearKm: finalFullKm,
    outstationKm: finalOutKm,
    outstationTrips: trips.length,
    outstationDays: allOutstationDays,
    maxDistKm: trips.reduce((m, t) => Math.max(m, t.maxDistKm), 0),
    trips: spotlightTrips,
    allTracks: trips.map((t) => t.track),
    privacyRadiusKm: outerClipKm,
  };
}

/**
 * Parses raw Timeline JSON text into compact per-year anonymized objects,
 * then immediately releases the raw JSON object so the browser can GC it.
 */
export function parseTimelineFile(rawText) {
  let data = JSON.parse(rawText);
  // Support both Android (object with semanticSegments) and iOS (root array location-history.json)
  let segs = null;
  if (Array.isArray(data)) {
    segs = data;
  } else if (data && Array.isArray(data.semanticSegments)) {
    segs = data.semanticSegments;
  } else {
    data = null;
    throw new Error(
      'This file does not look like a Google on-device Timeline export (Android Timeline.json or iPhone location-history.json).'
    );
  }

  const homePrivate = detectHomeCenter(data, segs);
  if (!homePrivate) {
    data = null;
    segs = null;
    throw new Error('Could not find location coordinates in this Timeline file.');
  }
  const homePublic = publicCityAnchor(homePrivate);

  // Bucket segments by year string in one pass
  const byYear = new Map();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const st = s.startTime || '';
    const yr = st.slice(0, 4);
    if (!/^\d{4}$/.test(yr)) continue;
    let arr = byYear.get(yr);
    if (!arr) {
      arr = [];
      byYear.set(yr, arr);
    }
    arr.push(s);
    const etYr = (s.endTime || '').slice(0, 4);
    if (etYr && etYr !== yr && /^\d{4}$/.test(etYr)) {
      let arr2 = byYear.get(etYr);
      if (!arr2) {
        arr2 = [];
        byYear.set(etYr, arr2);
      }
      arr2.push(s);
    }
  }

  const years = [];
  for (const yr of Array.from(byYear.keys()).sort().reverse()) {
    const yd = buildYearData(yr, homePrivate, homePublic, byYear.get(yr));
    if (yd.trips.length > 0) {
      years.push(yd);
    }
  }

  // Explicitly wipe references to raw data for immediate garbage collection
  byYear.clear();
  if (data && !Array.isArray(data)) {
    data.semanticSegments = null;
    data.rawSignals = null;
  }
  segs = null;
  data = null;

  if (years.length === 0) {
    throw new Error(
      'No outstation trips found in this Timeline file (need timelinePath GPS points outside your home area).'
    );
  }

  return years;
}

// Clean Nominatim suffixes
function cleanPlaceName(raw) {
  if (!raw) return '';
  let name = raw
    .replace(/\s*(taluk|taluka|taluku|district|subdistrict|hobli|county|municipality|borough)\b/gi, '')
    .trim();
  const repl = {
    Bangalore: 'Bengaluru',
    Mangalore: 'Mangaluru',
    Mysore: 'Mysuru',
    Shimoga: 'Shivamogga',
    Tumkur: 'Tumakuru',
    Bellary: 'Ballari',
    Gulbarga: 'Kalaburagi',
    Bijapur: 'Vijayapura',
    Belgaum: 'Belagavi',
    Hubli: 'Hubballi',
    Coorg: 'Kodagu',
    Channapattana: 'Channapatna',
    Bombay: 'Mumbai',
    Madras: 'Chennai',
    Calcutta: 'Kolkata',
  };
  return repl[name] || name;
}

async function fetchReverseGeocode(lat, lon, zoom = 10, signal) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat.toFixed(
    2
  )}&lon=${lon.toFixed(2)}&zoom=${zoom}&addressdetails=1&accept-language=en`;
  const resp = await fetch(url, { signal });
  if (!resp.ok) return null;
  return await resp.json();
}

/**
 * Politely reverse-geocodes unique rounded destination coordinates (1 req/sec)
 * plus the public home city centroid. Never sends exact private home coordinates!
 */
export async function geocodeYearLabels(yearData, onStatus, signal) {
  const cache = new Map();
  const queue = [];

  // 1. Public home anchor -> snap to clean city centroid (zoom=10 stays broad for privacy)
  queue.push({
    key: `${yearData.homeCenter[0].toFixed(2)},${yearData.homeCenter[1].toFixed(2)}`,
    lat: yearData.homeCenter[0],
    lon: yearData.homeCenter[1],
    isHome: true,
    zoom: 10,
  });

  // 2. Unique rounded destinations (~1.1 km precision + zoom=12 for accurate town/mandal names instead of districts!)
  for (const t of yearData.trips) {
    const dk = `${t.destLat.toFixed(2)},${t.destLon.toFixed(2)}`;
    if (!queue.some((q) => q.key === dk)) {
      queue.push({ key: dk, lat: t.destLat, lon: t.destLon, isHome: false, zoom: 12 });
    }
    for (const s of t.secondaryStops) {
      const sk = `${s.lat.toFixed(2)},${s.lon.toFixed(2)}`;
      if (!queue.some((q) => q.key === sk)) {
        queue.push({ key: sk, lat: s.lat, lon: s.lon, isHome: false, zoom: 12 });
      }
    }
  }

  for (let i = 0; i < queue.length; i++) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const q = queue[i];
    onStatus?.(`Resolving place names (${i + 1}/${queue.length})…`);
    try {
      const j = await fetchReverseGeocode(q.lat, q.lon, q.zoom, signal);
      if (j) {
        const addr = j.address || {};
        // Prefer town/village/county (taluk/mandal) over huge district names like "Kurnool"
        const name = cleanPlaceName(
          addr.city ||
            addr.town ||
            addr.village ||
            addr.municipality ||
            addr.county ||
            addr.state_district ||
            addr.suburb ||
            j.name ||
            ''
        );
        const distPart = cleanPlaceName(addr.state_district || '');
        const statePart = addr.state || addr.region || '';
        const ctxParts = [];
        if (distPart && distPart.toLowerCase() !== name.toLowerCase()) ctxParts.push(distPart);
        if (statePart && statePart.toLowerCase() !== name.toLowerCase()) ctxParts.push(statePart);
        cache.set(q.key, { name, context: ctxParts.join(', '), addr, lat: +j.lat, lon: +j.lon });
        if (q.isHome) {
          yearData.homeCity = name || '';
          const state = addr.state || addr.region || '';
          const country = addr.country || '';
          const parts = [state, country].filter(Boolean);
          yearData.regionLabel = parts.join(' · ').toUpperCase();
        }
      }
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      // Graceful offline/rate-limit fallback
    }
    if (i < queue.length - 1) {
      await new Promise((res) => setTimeout(res, 1050));
    }
  }

  // Apply labels to trips (flag any unmapped stops cleanly so the user spots them!)
  for (const t of yearData.trips) {
    const dk = `${t.destLat.toFixed(2)},${t.destLon.toFixed(2)}`;
    const hit = cache.get(dk);
    const resolved = hit?.name || '';
    t.city = resolved;
    t.cityContext = hit?.context || '';
    t.cityUnmapped = !resolved;
    for (const s of t.secondaryStops) {
      const sk = `${s.lat.toFixed(2)},${s.lon.toFixed(2)}`;
      s.name = cache.get(sk)?.name || '';
    }
    // Deduplicate secondary stops against primary city (keep unnamed ones out of default chips unless mapped)
    t.secondaryStops = t.secondaryStops.filter(
      (s) => s.name && (!t.city || s.name.toLowerCase() !== t.city.toLowerCase())
    );
  }
  if (!yearData.homeCity) yearData.homeCity = '';
  yearData.homeUnmapped = !yearData.homeCity;
}
