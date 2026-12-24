# Status and next steps

## Current status (2026-12-24)
- The live site still runs the June 2026 version.
- The mobile performance work is finished on the branch `perf/mobile-optimisation`. All 20 artworks and 7 films passed automated checks in Chrome at phone and desktop size.

## In progress
- [ ] **Test the branch on a real phone**, ideally an iPhone. So far it has only been tested in desktop Chrome.
- [ ] **Cloudflare's build of this branch failed** (24 Dec). A clean clone builds fine. Likely cause, not confirmed: branches use `wrangler versions upload`, which needs a `wrangler.jsonc`, and the repo has none. Check the build log in the dashboard. `main` built successfully in June and uses its own deploy command, set in the dashboard.
- [ ] Merge to `main` and push (this publishes it), then check the live site, including films.
- [ ] Run `npm run deploy:gh` to update the GitHub Pages copy.

## Ideas for later
- **Films:** they are 22–75 MB each. Smaller versions would start faster on mobile data. `Be Not Afraid` and `Pseudosynthesis` also have their index at the end of the file, which delays playback (`ffmpeg -movflags +faststart` fixes it).
- **Film hosting:** `r2.dev` addresses are rate-limited and meant for development. Cloudflare recommends a custom domain for the bucket.
- **Repo visibility:** the GitHub repo is public. Decide whether that is intended. Going private affects GitHub Pages, which needs a paid plan for private repos.
- **Unused files:** about 60 MB in `public/` is unused (old models, six narrations for the film works). Visitors never download it, but it is uploaded with each deploy. Kept on purpose for now.
- **Logo:** the title screen asks for `art/images/logo.png`, which does not exist. It is hidden, so nothing looks broken.
