# Year in Motion — Private Satellite Timeline Reel Generator

A 100% client-side static website that turns Google's on-device **Timeline JSON** export (`semanticSegments`) into a cinematic **9:16 vertical satellite travel reel** (1080×1920 MP4).

## Privacy by Architecture
- **Zero uploads:** Your `.json` file is never sent to any server — everything runs inside your browser tab.
- **Immediate wipe:** As soon as the file is parsed into compact, anonymized outstation tracks, the raw JSON text/object is dropped from memory.
- **Home/Work masking:** Points inside your private home radius (default 28 km / 22 km interior for outstation trips) are clipped automatically and anchored to your public city centroid.
- **External requests:**
  - Satellite tiles from **Esri World Imagery** (CORS-enabled).
  - City labels from **OpenStreetMap Nominatim** using rounded destination coordinates only (~1 km precision, never your home address).

## Run Locally
Serve the folder over HTTP (required for ES modules):

```bash
cd timeline-reel-web
python -m http.server 8080
```

Then open **http://localhost:8080** in Chrome or Edge.

## Deploy Free (Static Hosting)
Drop the `timeline-reel-web/` folder directly onto:
- **Cloudflare Pages**
- **GitHub Pages**
- **Netlify** (drag-and-drop)
- **Vercel**

No build step, no backend, no API keys required.

## Browser Support
- **Chrome / Edge / Chromium (desktop):** Native H.264 `.mp4` via WebCodecs + locally vendored `mp4-muxer`.
- **Other browsers without WebCodecs AVC:** Falls back to `MediaRecorder` (`.webm`).
