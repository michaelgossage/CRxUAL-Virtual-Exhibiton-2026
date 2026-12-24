# CRxUAL Virtual Exhibition 2026

A Three.js-based interactive 3D virtual art exhibition. Visitors walk through a virtual gallery, click artworks to focus, read descriptions, watch video works, and listen to audio narrations.

---

## How it works and where it lives

**The short version:** the code is on GitHub. Pushing to `main` makes Cloudflare rebuild and publish the site automatically. The films are stored separately, in a Cloudflare storage bucket.

```
 Your Mac  ──git push──▶  GitHub (main)  ──automatic build──▶  Cloudflare Worker  ──▶  visitors
                                                                                      ▲
                                             Cloudflare R2 bucket (7 films) ──────────┘
```

| What | Where |
|---|---|
| **Main site** | https://virtual-exhibition.creative-transformation-award-ual.com |
| Code | https://github.com/michaelgossage/CRxUAL-Virtual-Exhibiton-2026 (public repo) |
| Hosting | Cloudflare Worker named `cr-ual-virtual-exhibiton-2026` (static files only, no server code) |
| Same site, Cloudflare's own address | https://cr-ual-virtual-exhibiton-2026.michaelgossage.workers.dev (films are blocked here, see below) |
| Second copy | https://michaelgossage.github.io/CRxUAL-Virtual-Exhibiton-2026/ (GitHub Pages, `gh-pages` branch) |
| Films | Cloudflare R2: `https://pub-866c71617b57495a9adcc2fe87aaff0e.r2.dev/film/` |
| Images, 3D models, narration | In this repo, under `public/` |

### Publishing a change

1. Work on a branch and test it: `npm run dev`.
2. Merge to `main` and `git push`. Cloudflare builds and publishes it by itself.
3. Check it worked: on GitHub, the newest commit on `main` shows a tick for **Workers Builds**. Or in the Cloudflare dashboard: Workers & Pages → `cr-ual-virtual-exhibiton-2026` → Deployments.
4. **GitHub Pages does not update by itself.** Run `npm run deploy:gh` as well, or the second copy falls behind.

### Undoing a bad release

- **Fastest:** Cloudflare dashboard → the Worker → Deployments → pick the previous version → Rollback.
- **Then fix the code:** `git revert <commit>` and push. Otherwise the next push publishes the problem again.

### Settings that exist only in the Cloudflare dashboard

None of these are in the code, so note any change you make to them here:

- the connection between the GitHub repo and the Worker, and its build command
- the custom domain
- the film bucket and its CORS list (which sites may play the films)

### Films

The film addresses are written directly into `src/world/World.js`:

| Artwork | File in the bucket's `film/` folder |
|---|---|
| The Noös-∞ | `Invocation of the Black flame_MB.mp4` |
| No Longer Us | `No Longer Us_MB.mp4` |
| Pseudosynthesis | `Pseudosynthesis.mp4` |
| Synesthetic Skin | `Synesthetic Skin_MB.mp4` |
| Lust Feels Like Bad Luck | `PYTKO - Lust Feels Like Bad Luck_CROP.mp4` |
| Be Not Afraid | `Be Not Afraid.mp4` |
| Symbion | `Show_Video_ShuyangWang_MB.mp4` |

To replace one: upload the new file to the bucket under a new name, change the address in `World.js`, and publish.

**If films stop playing on a new address,** it is almost certainly the CORS list. The bucket only lets approved sites play them: the custom domain, GitHub Pages and `https://localhost:8457`. Add the new address in the Cloudflare dashboard: R2 → the bucket → Settings → CORS policy.

### What happens when someone visits

1. The title screen shows while the **lobby** loads. Start appears when it is ready.
2. The **Pavilion** and **Eagle Bar** load quietly in the background. Picking one early shows "Opening…", then travels there.
3. Each film loads only when it is opened. Phones get smaller images and simpler glass and shadows than desktops.

---

## Quick Start

```bash
npm install
npm run dev        # dev server at https://localhost:8457 (HTTPS, LAN-accessible)
npm run build      # production build → /dist (base path /)
npm run build:gh   # production build → /dist with GitHub Pages base path
npm run deploy:gh  # build:gh + push to gh-pages branch
```

Requires Node.js 20 or newer.

Test on a phone: connect it to the same Wi-Fi, run `npm run dev`, and open the "Network" address it prints. Accept the certificate warning. Films will not play this way, because that address is not on the bucket's CORS list.

---

## Adding Content

All artworks are registered in `src/world/World.js`. Each call to `_registerArtwork()` adds the piece to the navigation list and makes it focusable.

---

### Image Artwork

```js
this._registerArtwork(this.screenManager.addScreen({
  url: "/art/images/work.jpg",
  width: 3,              // world units wide
  height: 2,             // world units tall
  position: [x, y, z],
  rotation: [0, 90, 0],  // degrees — Y rotation faces artwork toward viewer
  clickable: true,
  plinthVisible: true,   // grey pedestal below the screen
  text: "Work Title",    // small label rendered below the screen
  artworkInfo: {
    title: "Work Title",
    artist: "Artist Name",
    description: "Shown in the info panel when focused."
  }
}));
```

Aspect ratio is detected automatically from the image — no manual step needed.

---

### Video Artwork

Same as an image screen but point `url` at a video file:

```js
this._registerArtwork(this.screenManager.addScreen({
  url: "/art/film/work.mp4",        // .mp4 / .webm / .ogg
  poster: "/art/images/still.jpg",  // optional: frame shown before focus
  width: 3,
  height: 2,
  position: [x, y, z],
  rotation: [0, 0, 0],
  clickable: true,
  artworkInfo: {
    title: "Film Title",
    artist: "Artist Name",
    description: "Description shown in the info panel."
  }
}));
```

Video behaviour: stays paused until the visitor focuses the artwork, autoplays on focus, pauses and restores the poster on unfocus. Tapping while focused toggles play/pause. Only one video plays at a time.

---

### Audio Narration

Any non-video artwork can have a spoken narration that plays automatically when focused. Add a `narration` field to `artworkInfo`:

```js
artworkInfo: {
  title: "Work Title",
  artist: "Artist Name",
  description: "This sentence is read aloud. So is this one.",
  narration: "/art/audio/work-title.m4a"   // ← add this
}
```

When the visitor focuses this artwork, an audio player appears at the bottom of the info panel (identical in style to the video controls). The narration plays automatically and can be scrubbed, paused, or replayed.

**Recommended audio format:** AAC `.m4a`, mono, 64 kbps — approximately 1 MB per 2 minutes.

#### Synchronized text highlighting (optional)

To have the description highlight sentence-by-sentence as the narration plays, add a cues file alongside the audio and reference it in `artworkInfo`:

```js
artworkInfo: {
  title: "Work Title",
  artist: "Artist Name",
  description: "Sentence one. Sentence two. Sentence three.",
  narration: "/art/audio/work-title.m4a",
  narrationCues: "/art/audio/work-title.cues.json"
}
```

The cues file is a JSON object with a `segments` array. Each segment has `start_time` and `end_time` in seconds. Sentences are matched to `description` by position (first segment → first sentence, etc.):

```json
{
  "segments": [
    { "start_time": 0.0,  "end_time": 4.2,  "text": "First sentence." },
    { "start_time": 4.2,  "end_time": 9.8,  "text": "Second sentence." },
    { "start_time": 9.8,  "end_time": 15.1, "text": "Third sentence." }
  ]
}
```

The `text` field is optional — only `start_time` and `end_time` are used by the player.

Place the file next to the audio:

```
public/art/audio/
  work-title.m4a
  work-title.json
```

#### Generating narration audio

**Option A — AI text-to-speech (recommended)**

Use ElevenLabs, OpenAI TTS, or similar. Paste the description text and download the audio file. These services produce natural-sounding voice at high quality and are fast to iterate.

**Option B — Self-recorded**

Record yourself reading the description in any DAW or voice recorder app. Export as `.m4a` or `.mp3`.

#### Asset location

Place audio files in:

```
public/art/audio/
  work-title.m4a
```

Reference them with a root-relative path: `"/art/audio/work-title.m4a"`.

---

### 3D Model

```js
this.screenManager.addModel({
  url: import.meta.env.BASE_URL + "art/models/sculpture.glb",
  position: [x, y, z],
  rotation: [0, 90, 0],  // degrees
  normalizeTo: 1.4,       // auto-scale: largest dimension → this value in world units
  clickable: true,
  plinthVisible: true,
  playAnimation: "first", // "first" | null | animation clip name
  artworkInfo: {
    title: "Sculpture Title",
    artist: "Artist Name",
    description: "Description."
  }
}).then(modelRoot => {
  this._registerArtwork(modelRoot); // models load async
});
```

Hitbox is computed automatically from the model bounds, or supply `hitboxSize: [w, h, d]` to override.

---

### Carousel / Biography Screen

Shows a title, bio text, and a cycling image gallery on a single screen:

```js
this._registerArtwork(this.screenManager.addContentScreen({
  content: {
    title: "Artist Name",
    artist: "Chancery Rosewood",
    bio: "Biography text shown alongside the images.",
    images: ["/art/images/img1.jpg", "/art/images/img2.jpg"]
  },
  width: 2,
  height: 2.25,
  position: [x, y, z],
  rotation: [0, 30, 0],
  transitionDuration: 0.35   // cross-fade between images, seconds
}).screenMesh);
```

Note: `addContentScreen` returns `{ screenMesh, infoMesh, prevBtn, nextBtn, carousel }` — pass `.screenMesh` to `_registerArtwork`.

---

## Locations

Named camera positions let visitors teleport around the space. Define them once:

```js
this.locations.setLocations({
  lobby:    { camera: { pos: [0, 0.8, 0],      lookAt: [0, 1.2, -1]   } },
  galleryA: { camera: { pos: [-29, 0.8, -20],  lookAt: [-14, 1.2, -6] } },
  galleryB: { camera: { pos: [15, 0.8, 5],     lookAt: [15, 1.2, -5]  } },
});
```

Add a button to `index.html`:

```html
<div class="btn" data-loc="galleryA">Gallery A</div>
```

`App.js` binds all `data-loc` buttons automatically. Switching location while an artwork is focused cleanly stops any playing video or narration before travelling.

---

## Resolution on phones

Phones and tablets start at 1.5× resolution. If frames stay smooth it rises to 2×; if they are slow it drops, to 1× at the lowest. A level that proved too slow is not tried again during that visit. Settings are at the top of `src/core/AdaptiveResolution.js`. Computers always use up to 2×.

---

## Proximity Reveal System

As visitors walk through the gallery, the environment geometry reveals its colour in a persistent trail behind the camera. Focusing an artwork triggers a permanent reveal at that location, with a gold ring around the edge.

Temporary tap/mouse reveals and the gold burst are **compiled out** (`TRANSIENT_REVEALS = false`) because the exhibition does not use them and they cost every pixel on screen.

The GPU cost is a fixed number of texture samples per fragment regardless of how many reveals exist — safe on mobile and Safari.

### Applying to environment GLBs

In `World.js`, inside the GLB `traverse` callback, call `applyProximityRevealToMaterial` instead of replacing the material. This preserves the model's existing textures and PBR properties:

```js
model.traverse((child) => {
  if (child.isMesh) {
    applyProximityRevealToMaterial(child.material, this.proximityReveal, { fogColor: 0x000000 });
    this._envMeshes.push(child); // needed for tap/click raycasting
  }
});
```

`fogColor` is the hidden (unrevealed) colour — `0x000000` is black, `0xffffff` is white.

### Tuning

All constants are at the top of `src/shaders/proximityRevealMaterial.js`:

| Constant | Default | What it controls |
|---|---|---|
| `REVEAL_RADIUS` | `6.0` | World-unit radius of camera trail **and** artwork-focus permanent circles |
| `TEMP_REVEAL_RADIUS` | `2.5` | World-unit radius of tap/click/mouse-trail circles |
| `SAMPLE_DIST` | `0.2` | How far the camera must move before a new trail point is painted |
| `TEX_W` / `TEX_D` | `192` | Horizontal voxel resolution (X and Z axes) |
| `TEX_H` | `64` | Vertical voxel resolution (Y axis) |
| `FADE_IN_DUR_MS` | `1800` | How long permanent reveals take to fade in (ms) |
| `TEMP_FADE_IN_MS` | `300` | How long tap/mouse reveals take to fade in (ms) |
| `TEMP_REVEAL_DUR` | `4.0` | How long temporary reveals stay visible before fading out (seconds) |
| `GOLD_DUR_MS` | `9000` | How long the gold burst lasts after a permanent reveal (ms) |
| `UNLIT_FOG` | `true` | `true` = unrevealed areas are flat/unlit grey; `false` = unrevealed areas still lit by scene lights |
| `FOG_LIT_BLEND` | `0.2` | 0–1: how much scene lighting bleeds into the fog. `0` = fully flat, `0.08` = subtle ambient glow, `1` = fully lit (only meaningful when `UNLIT_FOG = true`) |

### Feature flags

Each behaviour can be toggled at runtime — useful for a settings/quality page, or to test performance on device:

```js
// Access from anywhere via the debug handle:
const f = window.__APP__.world.proximityReveal.features;

f.cameraTrail     = true;  // persistent colour trail as camera moves
f.permanentFadeIn = true;  // permanent reveals fade in smoothly (vs. instant pop)
f.edgeNoise       = true;  // organic noise texture on reveal edges
// These three also need TRANSIENT_REVEALS = true in proximityRevealMaterial.js:
f.tapReveal       = true;  // tap/click on environment paints a temporary reveal
f.mouseTrail      = true;  // mouse movement paints temporary reveals while idle
f.goldRing        = true;  // gold burst on permanent reveals
```

Turning off `edgeNoise` reduces CPU cost per paint call. Turning off `tapReveal` or `mouseTrail` skips temporary reveal painting for those input modes.

### Edge noise texture

Drop any tileable greyscale PNG at:

```
public/art/textures/noise.png
```

It is loaded once at startup and used to add variation to reveal edges. Any resolution works — 128×128 or 256×256 is plenty. If the file is missing, a deterministic hash is used as a fallback (a warning is logged to the console).

Good sources: ambientCG, Poly Haven (greyscale noise / Perlin / Voronoi packs).

## Optimised Images and Models

Originals live in `public/art`. The site loads smaller copies from `public/art-opt` and uses the original if a copy is missing or fails. So new artwork works straight away, just unoptimised.

After adding or replacing anything in `public/art`, regenerate the copies and commit the result:

```bash
cd tools/optimize-assets
npm install
npm start
```

It makes WebP images (1024 px for phones, 1920 px for desktop) and converts the textures inside GLB files. It never changes the originals. **If you replace an original without running it, the site keeps showing the old copy.**

---

## Asset Folder Reference

```
public/
  art/
    ArtistName_WorkTitle/   — per-artist folder (structure inside is flexible)
      image.jpg
      3D/
        model.glb
    hdri/                   — HDRI and background equirect images
    textures/
      radial-512px.jpg      — artwork reveal mask (required, do not remove)
      noise.png             — optional tileable noise for proximity reveal edges
    Building/               — environment GLBs (lobby, bar, pavilion geometry)
  art-opt/                  — generated smaller copies, do not edit by hand
  audio/                    — narration audio files + cue JSON files
  draco/                    — 3D model decoder (copied from three.js)
  _headers                  — browser caching rules (Cloudflare only)
```

For images or audio hosted on a CDN, pass the full URL directly — e.g. `"https://cdn.example.com/art/work.jpg"`.

---

## Deployment

See [How it works and where it lives](#how-it-works-and-where-it-lives).

On GitHub Pages the site is served from the path `/CRxUAL-Virtual-Exhibiton-2026/`; on Cloudflare it is at the root. All `import.meta.env.BASE_URL` references resolve correctly after build.

---

## Debugging

Pass `debugOn: true` when constructing `ScreenManager` in `World.js` to make hitboxes visible as wireframe boxes — useful when positioning clickable areas:

```js
this.screenManager = new ScreenManager({ scene: this.scene, camera: this.camera, debugOn: true });
```
