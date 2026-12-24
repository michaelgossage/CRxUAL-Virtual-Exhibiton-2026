# Notes, gotchas and decisions

## Loading
- **A timeout must measure stalled downloads, not total time.** The old 8 s limit cancelled and restarted large files on slow connections until they failed for good. It never showed on fast Wi-Fi.
- **three.js r160 compiles different shaders for the canvas and for render targets**, because output colour space is part of the shader. We draw through `EffectComposer`, so warming up against the canvas prepared the wrong versions and everything recompiled on first view. `World._warmUp()` renders into a small target instead.
- `_warmUp()` uses render layer 31. Lights must be on that layer too, or unlit shader versions get compiled. It also holds back the shadow pass, which must see the whole scene.
- **Textures have fixed-size storage.** Replacing a 1×1 placeholder with a real image needs `texture.dispose()` first, or the upload fails and the artwork stays blank.
- three.js uploads images when first drawn, which causes a stutter. `queueUpload()` uploads them one per frame as they load.
- The lighting (HDRI) is part of lobby readiness, because its arrival changes every material's shader.

## Rendering
- `transmission` materials make three.js draw the scene twice per frame. On phones, glass becomes plain transparent.
- **The curtains and bar bottles also use transmission.** Making them transparent drew the curtains over the Black Swan images. They are solid on phones instead.
- The reveal effect re-uploads about 2.3 MB each time it changes, so phones update it less often.

- **Adaptive resolution cannot see spare capacity**, because browsers cap the frame rate. It has to try a sharper level and step back if frames slow down.
- iOS Low Power Mode limits pages to 30 fps whatever the resolution. If dropping to 1× does not help, the starting sharpness is restored.
- `EffectComposer` keeps its own pixel ratio: call its `setPixelRatio()` as well as the renderer's.
- Avoid `findLastIndex()` and `.at()`: iPhones before iOS 15.4 do not have them, and the site would not start.

## Hosting
- On Cloudflare, a missing file returns the home page with status 200, not a 404. A broken asset path looks like a corrupt file: check the content type.
- `public/_headers` controls caching on Cloudflare; GitHub Pages ignores it. Files in `/art`, `/art-opt` and `/audio` are cached for a day, so rename a file if a change must show at once.
- Films need a CORS-approved address. For local tests that means `https://localhost:8457` exactly; other ports and the Wi-Fi address are blocked.

## Tools
- `tools/optimize-assets` has its own `package.json`, so the site's build does not install image tools. It copies model geometry byte for byte and only converts textures.
- It only processes files named in `src/world/World.js`.
