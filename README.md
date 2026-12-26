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

| Feature | Details |
| :--- | :--- |
| **100% Local Processing** | No backend, no accounts, no file uploads. Your timeline never leaves your device. |
| **Demo Mode & Manual Builder** | Click **Try with Demo Data** for an instant fictional California Coast & Sierra reel, or **Fill trips manually** to animate curved round-trip arcs between any cities. |
| **4 Theme Presets** | **Classic Vibrant** (warm orange), **Dark Cinematic** (moody gold), **Minimal Emerald** (deep teal & mint), and **Multi-Color** (unique color for every trip across trails, pins, sparks, and heatmap). |
| **Custom Duration** | Choose **`30s`**, **`45s`**, **`60s`**, or **`90s`** with proportionally scaled intro, trip spotlights, heatmap, and outro card. |
| **Android & iPhone Support** | Reads both Google on-device exports (`Timeline.json` or `location-history.json`, including localized filenames) via JSON structure detection. |
| **Privacy Masking** | Detects your private home center, clips points inside your home radius (28 km outer / 22 km inner), and anchors routes to a rounded public city center. |
| **Full Trip Control** | Auto-fills place names via OpenStreetMap Nominatim with unmapped stops highlighted. Rename places, **uncheck to hide private trips** (removed from map, heatmap & totals), or click **+ Add missing trip** to insert routes absent from your JSON. |
| **9:16 Satellite Reels** | Smooth Web Mercator camera glides over **Esri World Imagery**, glowing active routes, corridor density heatmap with sweeping sparks, and a frosted-glass end card with yearly totals. |
| **In-Browser MP4 Export** | WebCodecs (`VideoEncoder`) + lazily loaded vendored [`mp4-muxer`](vendor/mp4-muxer.mjs) exports crisp `1080×1920 @ 30 fps` H.264 `.mp4` files (with automatic `MediaRecorder` fallback). |
| **Built-In Guide & FAQ** | Always-visible tabbed Android/iPhone export instructions (auto-detects iOS) plus structured `FAQPage` SEO markup. |

---

## Try It Live

Open **[gudibettumane.github.io/year-in-motion](https://gudibettumane.github.io/year-in-motion/)**, drop your `.json` export, pick a year, review/rename your trips, and download your reel.

> **Tip:** Works on mobile too, though **desktop Chrome or Edge** is recommended for the fastest and smoothest `1080×1920` H.264 MP4 encoding.

---

## How to Export Your Google Timeline JSON

- **Android:** **Settings → Location → Location services → Timeline** → **Export Timeline data** *(usually `Timeline.json`, or localized to your phone's language)*
- **iPhone:** **Google Maps → Profile picture → Your Timeline → ⋯ → Location & privacy settings → Export Timeline data → Save to Files** *(`Timeline.json` or `location-history.json`)*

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
├── index.html                  # App shell, SEO/FAQ schema & multi-step UI
├── styles.css                  # Responsive dark editorial styling
├── robots.txt                  # Search engine crawler instructions
├── sitemap.xml                 # XML sitemap for indexing
├── js/
│   ├── app.js                  # State flow, trip editor, skip/add builder & wipe controls
│   ├── demoData.js             # Fictional 2026 California demo dataset
│   ├── timelineParser.js       # Android & iOS Timeline JSON parser + privacy masking + geocoding
│   ├── tileManager.js          # Worldwide 3-tier CORS-safe Esri satellite tile loader
│   ├── reelRenderer.js         # 1080×1920 Canvas2D animation, themes, durations & heatmap
│   └── videoExporter.js        # WebCodecs H.264 MP4 exporter (lazy mp4-muxer) + fallback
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
