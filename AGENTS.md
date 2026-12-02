# fluffy-succotash — agent notes

- Game is static: `web/index.html`, `web/game.js` (single IIFE), `web/style.css`. No bundler.
- `window.__swag` is the test hook (pause/tick/state/blocked/nearDoor/Sound.renderOffline). Keep it when refactoring;
  the Playwright suite depends on it.
- Gameplay randomness uses `Math.random` (tests seed it). Audio must NOT use `Math.random` (it runs on a real-time
  timer and would break determinism) — it has its own PRNG.
- Run tests: `CHROMIUM_PATH=/usr/bin/chromium npx playwright test` (the devbox can't download Playwright browsers or
  pull Docker Hub / ECR Public base images, so `docker build` can't be verified in the sandbox).
- Ticking with `render=true` costs ~7-9ms/frame on the sandbox's software rasterizer; pass `render=false` for long
  simulated spans.
