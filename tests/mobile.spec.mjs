import { test, expect } from './helpers.mjs';

const touch = (page, selector, type, dx = 0, dy = 0) => page.evaluate(([sel, type, dx, dy]) => {
  const el = document.querySelector(sel), r = el.getBoundingClientRect();
  const t = new Touch({ identifier: 1, target: el, clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2 + dy });
  const list = type === 'touchend' ? [] : [t];
  el.dispatchEvent(new TouchEvent(type, { touches: list, targetTouches: list, changedTouches: [t], bubbles: true, cancelable: true }));
}, [selector, type, dx, dy]);

test.describe('touch controls', () => {
  test('touch UI shows and the joystick moves the player', async ({ game, page }) => {
    await expect(page.locator('#touch')).toBeVisible();
    await game.eval(() => { window.__swag.state.cars = []; window.__swag.state.peds = []; });
    const x0 = await game.state((S) => S.p.x);
    await touch(page, '#stick', 'touchstart', 50, 0);
    await game.tick(1);
    await touch(page, '#stick', 'touchend');
    const x1 = await game.state((S) => S.p.x);
    expect(x1 - x0).toBeCloseTo(210, -1);
    await game.tick(0.5);
    expect(await game.state((S) => S.p.x)).toBe(x1); // stops when released
  });

  test('RUN button sprints', async ({ game, page }) => {
    await game.eval(() => { window.__swag.state.cars = []; window.__swag.state.peds = []; });
    const x0 = await game.state((S) => S.p.x);
    await touch(page, '#tbtn-sprint', 'touchstart');
    await touch(page, '#stick', 'touchstart', 50, 0);
    await game.tick(1);
    await touch(page, '#stick', 'touchend'); await touch(page, '#tbtn-sprint', 'touchend');
    expect((await game.state((S) => S.p.x)) - x0).toBeCloseTo(330, -1);
  });

  test('E and THROW buttons work', async ({ game, page }) => {
    await game.toDoor('aria');
    await touch(page, '#tbtn-e', 'touchstart');
    await game.tick(1 / 60);
    expect(await game.state((S) => S.p.inside?.id)).toBe('aria');
    await game.fillBag(['Sticker']);
    await touch(page, '#tbtn-throw', 'touchstart');
    await game.tick(1 / 60);
    expect(await game.state((S) => S.projectiles.length)).toBe(1);
  });
});
