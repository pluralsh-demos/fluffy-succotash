# Swag Rush: Strip Run

A top-down, open-world swag-collecting game set on the Las Vegas Strip during conference week. Run between seven
venues (Wynn, Encore, Venetian Expo, Caesars Forum, ARIA, MGM Grand, Mandalay Bay), grab swag off the expo floors,
dodge Boulevard traffic, throw swag at Booth Staff to escape them, and bank your bag at your hotel locker before 6 PM.

Plain HTML5 canvas + JavaScript, no build step. All sound is synthesized with WebAudio (no audio assets).

## Controls

| Key | Action |
|---|---|
| WASD / Arrows | Run |
| Shift | Sprint |
| E | Enter / exit venue (at the gold door) |
| Space / F | Throw your cheapest swag at the nearest Booth Staff |
| M | Mute |

Touch devices get an on-screen joystick plus RUN / E / THROW buttons.

## Run locally

```bash
npm start                # node tests/serve.mjs -> http://localhost:8080
# or
docker build -t swag-rush . && docker run -p 8080:8080 swag-rush
```

## Tests

End-to-end tests drive the real game in Chromium via Playwright. The game exposes `window.__swag` so tests can pause
the real-time loop and step the simulation deterministically (Math.random is seeded per test).

```bash
npm ci
npx playwright install chromium      # or point at a system browser: CHROMIUM_PATH=/usr/bin/chromium
npm test
BASE_URL=https://swag-rush.lab.pocs.plural.sh npm test   # same suite against a deployed copy
```

Coverage: boot, movement/collision, map reachability (BFS from spawn to every door), venues, pickups and restock,
bag cap, banking and bonuses, hype/staff chase, throwing (targeting, homing, cooldown, cheapest-item), traffic,
coffee, shuttles, end-of-day scoring and restart, audio (offline-rendered analysis of the ka-ching and every effect),
rendering/resize/frame budget, mobile touch controls, a keyboard-only playthrough, and a seeded random-input soak
that plays full days while checking invariants.

## Release & deploy

- **Image:** `.github/workflows/release.yml` runs the tests, then builds `linux/amd64` + `linux/arm64` and pushes to
  public ECR (`latest`, the commit SHA, and semver tags for `v*`). It authenticates through GitHub OIDC with the
  `swag-rush` stack's push role; no repo variables are needed (they're optional overrides).
- **Infra & Kubernetes:** everything is in [`deploy/`](deploy/): `deploy/terraform` (ECR Public repo + push role),
  `deploy/kubernetes` (Deployment/Service/Ingress/PDB) and `deploy/plural` (the Plural GitRepository, stack and
  ServiceDeployment that apply them to `ekslab-prod` from this repo). Bootstrap once with
  `kubectl apply -f deploy/plural/swag-rush.yaml` on the Plural mgmt cluster; see [deploy/README.md](deploy/README.md).
- **URL:** https://swag-rush.lab.pocs.plural.sh (Traefik ingress, cert-manager `dns01` TLS, external-dns record).
