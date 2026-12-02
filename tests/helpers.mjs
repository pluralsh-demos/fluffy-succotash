import { test as base, expect } from '@playwright/test';

// Deterministic Math.random (mulberry32) injected before the game script runs.
const seedScript = (seed) => `
  (() => { let a = ${seed} >>> 0;
    Math.random = function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  })();`;

export const test = base.extend({
  seed: [12345, { option: true }],
  // Every test fails if the page logs an error or throws.
  page: async ({ page, seed }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.addInitScript(seedScript(seed));
    await use(page);
    expect(errors, 'no page errors or console errors').toEqual([]);
  },
  // Started, paused game with sound spies installed.
  game: async ({ page }, use) => {
    await page.goto('/');
    await page.click('#start');
    await page.evaluate(() => {
      const g = window.__swag;
      g.pause(true);
      window.__sounds = [];
      for (const k of ['kaching', 'bank', 'throw', 'bonk', 'honk', 'grabbed', 'alarm', 'coffee', 'door', 'shuttle']) {
        const orig = g.Sound[k];
        g.Sound[k] = function (...a) { window.__sounds.push(k); return orig.apply(this, a); };
      }
    });
    await use(new Game(page));
  },
});
export { expect };

export class Game {
  constructor(page) { this.page = page; }
  eval(fn, arg) { return this.page.evaluate(fn, arg); }
  state(fn = (S) => S) { return this.page.evaluate(`(${fn})(window.__swag.state)`); }
  tick(seconds = 1 / 60, render = true) {
    return this.page.evaluate(([s, r]) => window.__swag.tick(1 / 60, Math.round(s * 60), r), [seconds, render]);
  }
  async press(key) { await this.page.keyboard.press(key); await this.tick(1 / 60); }
  sounds() { return this.page.evaluate(() => window.__sounds.slice()); }
  clearSounds() { return this.page.evaluate(() => { window.__sounds.length = 0; }); }
  /** Put the player on the street just outside a building's door. */
  toDoor(id) {
    return this.page.evaluate((id) => {
      const g = window.__swag, S = g.state;
      const b = id === 'hotel' ? g.HOTEL : g.VENUES.find((v) => v.id === id);
      S.p.inside = null; S.p.stun = 0;
      S.p.x = b.door.x + (b.x > g.BLVD_X ? -40 : 40); S.p.y = b.door.y;
    }, id);
  }
  async enter(id) { await this.toDoor(id); await this.press('e'); }
  /** Teleport to each listed swag item (by venue) and tick so pickups resolve. */
  async grab(venueId, count = Infinity, gapSeconds = 0.1) {
    const items = await this.page.evaluate(([v, c]) => window.__swag.state.swag
      .filter((s) => s.venue === v).slice(0, c === null ? undefined : c).map((s) => ({ x: s.x, y: s.y })), [venueId, Number.isFinite(count) ? count : null]);
    for (const it of items) {
      await this.page.evaluate((it) => { const p = window.__swag.state.p; p.x = it.x; p.y = it.y; p.stun = 0; }, it);
      await this.tick(gapSeconds);
    }
    return items.length;
  }
  /** Fill the bag with known items without going through the pickup flow. */
  fillBag(names) {
    return this.page.evaluate((names) => {
      const g = window.__swag;
      g.state.bag = names.map((n) => g.SWAG_TYPES.find((t) => t.name === n));
    }, names);
  }
}
