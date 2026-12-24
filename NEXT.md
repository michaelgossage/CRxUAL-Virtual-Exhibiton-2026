# Status and next steps

## Current status (2026-12-24)
- The mobile performance work and adaptive phone resolution are merged to `main`. All 20 artworks and 7 films passed automated checks in Chrome at phone and desktop size.
- An iPhone (iOS 27 Safari) showed the lobby and Pavilion correctly before adaptive resolution was added. Adaptive resolution itself has only been tested in Chrome and in Safari's engine on a Mac.

## In progress
- [ ] Check the live site on a real phone: sharpness, smoothness, Eagle Bar, films.
- [ ] A phone once showed everything shaded black until reloaded. It was probably the old live version, and has not been reproduced. Watch for it.
- [ ] **Cloudflare's builds of branches fail** (24 Dec). A clean clone builds fine. Likely cause, not confirmed: branches use `wrangler versions upload`, which needs a `wrangler.jsonc`, and the repo has none. Check the build log in the dashboard.

## Ideas for later
- **Films:** they are 22–75 MB each. Smaller versions would start faster on mobile data. `Be Not Afraid` and `Pseudosynthesis` also have their index at the end of the file, which delays playback (`ffmpeg -movflags +faststart` fixes it).
- **Film hosting:** `r2.dev` addresses are rate-limited and meant for development. Cloudflare recommends a custom domain for the bucket.
- **Repo visibility:** the GitHub repo is public. Decide whether that is intended. Going private affects GitHub Pages, which needs a paid plan for private repos.
- **Unused files:** about 60 MB in `public/` is unused (old models, six narrations for the film works). Visitors never download it, but it is uploaded with each deploy. Kept on purpose for now.
- **Logo:** the title screen asks for `art/images/logo.png`, which does not exist. It is hidden, so nothing looks broken.
