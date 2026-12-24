# Changelog

Newest first. Screenshots for the development timeline are in `docs/timeline/`.

## 2026-12-24 — Mobile performance and loading

![4G before and after](docs/timeline/2026-12-24-mobile-4g-before-after.jpg)
*Entering on a simulated 4G phone. Left: before, the building failed to load. Right: after.*

Measured in desktop Chrome with a phone-sized screen, not on a real phone:

| Mobile | Before | After |
|---|---|---|
| Time to Start, simulated 4G (10 Mbps) | 29 s, building missing | 10.4 s, complete |
| Time to Start, very slow (1.6 Mbps) | 32 s, building missing | 63 s, complete |
| Downloaded before Start, simulated 4G | 23 MB, incomplete | 12.3 MB |
| Downloaded before Start, fast connection | 54 MB | 15 MB |
| Graphics memory for art and textures (estimate) | 523 MB | 234 MB |
| Shaders compiled while looking around | 7 | 0 |
| Objects drawn per frame, lobby (average) | 87 | 46 |
| Time to draw a frame, looking around the lobby again (processor slowed 4×) | 4.2–5.2 ms | 2.0–2.7 ms at 1×, 3.5 ms with adaptive resolution |

- **Fixed:** the main building never appeared on slower connections, because downloads were cancelled after 8 seconds.
- **Fixed:** stutter the first time things came into view.
- **Fixed:** an artwork could stay blank if its image arrived late.
- **Changed:** only the lobby loads before Start. The Pavilion and Eagle Bar follow in the background.
- **Changed:** smaller images and model textures, falling back to the originals.
- **Changed:** films load nothing until their location is visited.
- **Changed (phones only):** sharper picture. Resolution adapts between 1× and 2× to what the phone can draw smoothly; it was fixed at 1×.
- **Changed (phones only):** simpler glass, no real-time shadow, less frequent reveal updates.
- **Added:** browser caching rules, self-hosted model decoder, `tools/optimize-assets`, project docs.

## 2026-06-11 — Launch fixes
- Loading feedback, mobile title link and other small fixes. See `git log` for earlier history.
