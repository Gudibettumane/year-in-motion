<div align="center">

# Year in Motion

**Turn your Google Timeline JSON into a cinematic 9:16 satellite travel reel — 100% locally in your browser.**

[![Live Demo](https://img.shields.io/badge/Live%20App-Try%20Now-ff6b2b?style=for-the-badge)](https://gudibettumane.github.io/year-in-motion/)
[![Privacy](https://img.shields.io/badge/Privacy-100%25%20Client--Side-46d39a?style=for-the-badge)](#privacy-by-architecture)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

<br />

<img src="docs/app-preview.png" alt="Year in Motion web app preview" width="760" />

</div>

---

## Features

- **100% Local Processing:** No backend, no accounts, no file uploads. Your timeline never leaves your device.
- **Demo Mode & Manual Trip Builder:** No timeline JSON handy? Click **Try with Demo Data** for an instant fictional California Coast & Sierra reel, or **Fill trips manually** to type your own cities & dates and animate curved arcs between them.
- **3 Theme Presets:** Switch between **Classic Vibrant** (warm orange), **Dark Cinematic** (moody gold), and **Minimal Emerald** (deep teal & mint) — grading both the satellite imagery and animated routes.
- **Android & iPhone Support:** Reads both Google's on-device Android export (`Timeline.json` with `semanticSegments`) and iPhone export (`location-history.json` root array with `geo:` coordinates).
- **Automatic Home & Work Privacy Masking:** Detects your private home center, clips points inside your home radius (28 km outer / 22 km inner for outstation trips), and anchors routes to a rounded public city center.
- **Editable Trip Names:** Place names are auto-filled via OpenStreetMap Nominatim, with unmapped stops clearly highlighted so you can rename Home City, intro subtitle, destinations, and secondary stops before rendering.
- **Cinema-Grade 9:16 Satellite Reels:** Smooth Web Mercator camera glides over **Esri World Imagery**, glowing warm-orange active routes, crisp white completed trails, a corridor density heatmap with sweeping sparks, and a frosted-glass end card with yearly totals.
- **Native In-Browser MP4 Export:** Uses WebCodecs (`VideoEncoder`) + vendored [`mp4-muxer`](vendor/mp4-muxer.mjs) to export crisp `1080×1920 @ 30 fps` H.264 `.mp4` files ready for Instagram Reels and YouTube Shorts (with automatic `MediaRecorder` fallback).

---

## Try It Live

Open **[gudibettumane.github.io/year-in-motion](https://gudibettumane.github.io/year-in-motion/)**, drop your `.json` export, pick a year, review/rename your trips, and download your reel.

> **Tip:** Works on mobile too, though **desktop Chrome or Edge** is recommended for the fastest and smoothest `1080×1920` H.264 MP4 encoding.

---

## How to Export Your Google Timeline JSON

- **Android:** **Settings → Location → Location services → Timeline** → **Export Timeline data**
- **iPhone:** **Google Maps → Profile picture → Your Timeline → ⋯ → Location & privacy settings → Export Timeline data → Save to Files**

---

## Privacy by Architecture

| Step | What happens to your data |
| :--- | :--- |
| **Upload & Parse** | Read strictly inside browser memory via `File.text()` — never transmitted anywhere. |
| **Immediate Wipe** | After extracting compact, home-clipped outstation routes per year, references to the raw JSON string and parsed segments are immediately dropped for garbage collection. |
| **City Labels** | Looks up place names from OpenStreetMap Nominatim using rounded destination coordinates (~1 km precision) — never your exact home address. |
| **Satellite Tiles** | Fetches public CORS-enabled imagery tiles from Esri World Imagery for your trip region. |
| **Analytics** | Anonymous, cookieless pageview counts via Cloudflare Web Analytics (no personal data, no ads, no cross-site tracking). |
| **Clear / Close** | Clicking **Clear data & start over** revokes blob URLs and closes all decoded `ImageBitmap` tiles. |

---

## Run Locally

No build step, bundler, or API keys required — just serve the folder over HTTP for ES modules:

```bash
git clone https://github.com/Gudibettumane/year-in-motion.git
cd year-in-motion
python -m http.server 8080
```

Then open **http://localhost:8080** in Chrome or Edge.

---

## Project Structure

```text
year-in-motion/
├── index.html                  # App shell, metadata & 4-step UI
├── styles.css                  # Responsive dark editorial styling
├── js/
│   ├── app.js                  # State flow, trip editor, live preview & wipe controls
│   ├── timelineParser.js       # Android & iOS Timeline JSON parser + privacy masking + geocoding
│   ├── tileManager.js          # Worldwide 3-tier CORS-safe Esri satellite tile loader
│   ├── reelRenderer.js         # 1080×1920 Canvas2D animation & frosted-glass renderer
│   └── videoExporter.js        # WebCodecs H.264 MP4 exporter + MediaRecorder fallback
├── vendor/
│   └── mp4-muxer.mjs           # Vendored mp4-muxer (v5.1.3)
├── docs/
│   └── app-preview.png         # UI screenshot for README & Open Graph previews
└── .github/workflows/pages.yml # Automatic GitHub Pages deployment
```

---

## Attribution

- Built with **[Google Antigravity](https://antigravity.google/)** (model: **Gemini Helium**)
- Satellite imagery © **Esri World Imagery**
- Reverse geocoding © **OpenStreetMap** contributors (Nominatim)
- MP4 muxing via **[mp4-muxer](https://github.com/Vanilagy/mp4-muxer)** (MIT)

*Google, Google Antigravity, and Gemini are trademarks of Google LLC. This is an independent project and is not affiliated with or endorsed by Google.*

## License

Released under the [MIT License](LICENSE).
