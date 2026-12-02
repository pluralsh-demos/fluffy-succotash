import { test, expect } from './helpers.mjs';

test.describe('boot', () => {
  test('title screen loads with assets and health endpoint', async ({ page, request }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Swag Rush: Strip Run');
    await expect(page.locator('#overlay h1')).toContainText('SWAG RUSH');
    await expect(page.locator('#start')).toBeVisible();
    await expect(page.locator('#hud')).toBeHidden();
    for (const path of ['/game.js', '/style.css', '/healthz']) expect((await request.get(path)).status(), path).toBe(200);
  });

  test('start shows HUD and initializes the world', async ({ game, page }) => {
    await expect(page.locator('#overlay')).toBeHidden();
    await expect(page.locator('#hud')).toBeVisible();
    const s = await game.eval(() => {
      const g = window.__swag, S = g.state;
      const perVenue = Object.fromEntries(g.VENUES.map((v) => [v.id, S.swag.filter((x) => x.venue === v.id).length]));
      const expected = Object.fromEntries(g.VENUES.map((v) => [v.id, v.swag]));
      return { perVenue, expected, cars: S.cars.length, peds: S.peds.length, coffee: S.coffee.length, bag: S.bag.length, banked: S.banked, hype: S.hype, venues: g.VENUES.length };
    });
    expect(s.venues).toBe(7);
    expect(s.perVenue).toEqual(s.expected);
    expect(s).toMatchObject({ cars: 18, peds: 60, coffee: 10, bag: 0, banked: 0, hype: 0 });
    await expect(page.locator('#clock')).toHaveText('08:00 AM');
    expect(await game.sounds()).toEqual([]); // spies installed after the start ka-ching
  });

  test('HUD clock tracks the day', async ({ game, page }) => {
    await game.tick(150, false); // half of 300s day -> 1:00 PM
    await game.tick(1 / 60);
    await expect(page.locator('#clock')).toHaveText('01:00 PM');
  });
});

test.describe('movement & collision', () => {
  test.beforeEach(async ({ game }) => { await game.eval(() => { window.__swag.state.cars = []; window.__swag.state.peds = []; }); });

  const measure = async (game, page, keysDown, seconds = 1, from = null) => {
    if (from) await game.eval((f) => { const p = window.__swag.state.p; p.x = f.x; p.y = f.y; }, from);
    const before = await game.state((S) => ({ x: S.p.x, y: S.p.y }));
    for (const k of keysDown) await page.keyboard.down(k);
    await game.tick(seconds);
    for (const k of keysDown) await page.keyboard.up(k);
    const after = await game.state((S) => ({ x: S.p.x, y: S.p.y }));
    return { dx: after.x - before.x, dy: after.y - before.y };
  };

  test('walk, sprint and diagonal speeds', async ({ game, page }) => {
    const open = { x: 1300, y: 3050 }; // middle of the boulevard (traffic removed)
    const walk = await measure(game, page, ['ArrowRight'], 1, open);
    expect(walk.dx).toBeCloseTo(210, -1);
    expect(walk.dy).toBe(0);
    const sprint = await measure(game, page, ['Shift', 'ArrowLeft'], 1, open);
    expect(sprint.dx).toBeCloseTo(-330, -1);
    const diag = await measure(game, page, ['w', 'd'], 1, open);
    expect(Math.hypot(diag.dx, diag.dy)).toBeCloseTo(210, -1);
    expect(diag.dx).toBeGreaterThan(0); expect(diag.dy).toBeLessThan(0);
  });

  test('heavy bag slows you down, coffee speeds you up', async ({ game, page }) => {
    await game.fillBag(Array(9).fill('Sticker'));
    const heavy = await measure(game, page, ['ArrowRight'], 1, { x: 1300, y: 3050 });
    expect(heavy.dx).toBeCloseTo(210 * 0.85, -1);
    await game.fillBag([]);
    await game.eval(() => { window.__swag.state.p.boost = 10; });
    const boosted = await measure(game, page, ['ArrowRight'], 1, { x: 1200, y: 3050 });
    expect(boosted.dx).toBeCloseTo(210 * 1.6, -1);
  });

  test('buildings block movement', async ({ game, page }) => {
    // Start is on the west sidewalk beside Mandalay Bay (x <= 1000).
    await measure(game, page, ['ArrowLeft'], 2);
    const x = await game.state((S) => S.p.x);
    expect(x).toBeGreaterThanOrEqual(1000 + 14);
    expect(x).toBeLessThan(1030);
  });

  test('world edges block movement', async ({ game, page }) => {
    await game.eval(() => { const p = window.__swag.state.p; p.x = 1180; p.y = 60; });
    await measure(game, page, ['ArrowUp'], 2);
    expect(await game.state((S) => S.p.y)).toBeGreaterThanOrEqual(20);
  });

  test('stun slows movement to 20%', async ({ game, page }) => {
    await game.eval(() => { window.__swag.state.p.stun = 5; });
    const d = await measure(game, page, ['ArrowRight'], 1, { x: 1300, y: 3050 });
    expect(d.dx).toBeCloseTo(42, -1);
  });
});

test.describe('map layout', () => {
  test('every door is reachable on foot from the start', async ({ game }) => {
    const unreachable = await game.eval(() => {
      const g = window.__swag, S = g.state, step = 20;
      const cols = Math.ceil(g.W / step), rows = Math.ceil(g.H / step);
      const free = (cx, cy) => !g.blocked(cx * step, cy * step);
      const seen = new Uint8Array(cols * rows);
      const q = [[Math.round(S.p.x / step), Math.round(S.p.y / step)]];
      seen[q[0][1] * cols + q[0][0]] = 1;
      while (q.length) {
        const [x, y] = q.pop();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[ny * cols + nx] || !free(nx, ny)) continue;
          seen[ny * cols + nx] = 1; q.push([nx, ny]);
        }
      }
      return [...g.VENUES, g.HOTEL].filter((b) => {
        const ox = b.door.x + (b.x > g.BLVD_X ? -40 : 40);
        return !seen[Math.round(b.door.y / step) * cols + Math.round(ox / step)];
      }).map((b) => b.name);
    });
    expect(unreachable).toEqual([]);
  });

  test('door spots are walkable and detected', async ({ game }) => {
    for (const id of ['wynn', 'encore', 'venetian', 'forum', 'aria', 'mgm', 'mandalay', 'hotel']) {
      await game.toDoor(id);
      const r = await game.eval(() => { const g = window.__swag, p = g.state.p; return { blocked: g.blocked(p.x, p.y), door: g.nearDoor()?.name }; });
      expect(r.blocked, id).toBe(false);
      expect(r.door, id).toBeTruthy();
    }
  });

  test('buildings do not overlap each other or the boulevard', async ({ game }) => {
    const problems = await game.eval(() => {
      const g = window.__swag, all = [...g.VENUES, ...g.FILLER, g.HOTEL], out = [];
      const ov = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) if (ov(all[i], all[j])) out.push(`${all[i].name} overlaps ${all[j].name}`);
        if (ov(all[i], { x: g.BLVD_X - 120, y: 0, w: g.BLVD_W + 240, h: g.H })) out.push(`${all[i].name} on the Strip`);
        for (const c of g.CROSS) if (ov(all[i], { x: 0, y: c.y, w: g.W, h: 140 })) out.push(`${all[i].name} on ${c.name}`);
      }
      return out;
    });
    expect(problems).toEqual([]);
  });

  test('coffee cups are spaced apart', async ({ game }) => {
    const minGap = await game.state((S) => Math.min(...S.coffee.flatMap((a, i) => S.coffee.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))));
    expect(minGap).toBeGreaterThan(48);
  });

  test('swag spawns inside its venue; coffee and shuttles are outdoors', async ({ game }) => {
    const bad = await game.eval(() => {
      const g = window.__swag, S = g.state, out = [];
      const inR = (o, b) => o.x > b.x && o.x < b.x + b.w && o.y > b.y && o.y < b.y + b.h;
      for (const s of S.swag) if (!inR(s, g.VENUES.find((v) => v.id === s.venue))) out.push(`swag outside ${s.venue}`);
      for (const c of [...S.coffee, ...g.SHUTTLES]) if (g.blocked(c.x, c.y)) out.push(`blocked item at ${c.x},${c.y}`);
      return out;
    });
    expect(bad).toEqual([]);
  });
});

test.describe('venues', () => {
  test('E does nothing away from a door', async ({ game }) => {
    await game.press('e');
    expect(await game.state((S) => S.p.inside)).toBeNull();
  });

  test('enter, stay inside the walls, and exit at the door', async ({ game, page }) => {
    await game.enter('venetian');
    let s = await game.state((S) => ({ inside: S.p.inside?.id, msg: S.msg }));
    expect(s).toEqual({ inside: 'venetian', msg: 'Welcome to Venetian Expo!' });
    expect(await game.sounds()).toContain('door');

    await page.keyboard.down('ArrowRight'); await game.tick(8); await page.keyboard.up('ArrowRight');
    const pos = await game.eval(() => { const S = window.__swag.state, b = S.p.inside; return { x: S.p.x, right: b.x + b.w, inside: !!S.p.inside }; });
    expect(pos.inside).toBe(true);
    expect(pos.x).toBeLessThanOrEqual(pos.right - 14);

    await game.press('e'); // far from door -> stays in
    s = await game.state((S) => ({ inside: S.p.inside?.id, msg: S.msg }));
    expect(s.inside).toBe('venetian');
    expect(s.msg).toMatch(/exit door/);

    await game.eval(() => { const S = window.__swag.state, d = S.p.inside.door; S.p.x = d.x + 40; S.p.y = d.y; });
    await game.press('e');
    const out = await game.eval(() => { const g = window.__swag, p = g.state.p; return { inside: p.inside, blocked: g.blocked(p.x, p.y) }; });
    expect(out).toEqual({ inside: null, blocked: false });
  });

  test('works for every venue', async ({ game }) => {
    for (const id of ['wynn', 'encore', 'venetian', 'forum', 'aria', 'mgm', 'mandalay', 'hotel']) {
      await game.enter(id);
      expect(await game.state((S) => S.p.inside && (S.p.inside.id || 'hotel')), id).toBe(id);
      await game.press('e');
      expect(await game.state((S) => S.p.inside), id).toBeNull();
    }
  });
});

test.describe('collecting swag', () => {
  test('pickup adds to bag with a ka-ching per item', async ({ game, page }) => {
    await game.enter('aria');
    await game.clearSounds();
    const n = await game.grab('aria', 3, 3); // slow grabs -> no hype
    const s = await game.state((S) => ({ bag: S.bag.length, col: S.collected.aria, left: S.swag.filter((x) => x.venue === 'aria').length, hype: S.hype }));
    expect(n).toBe(3);
    expect(s).toEqual({ bag: 3, col: 3, left: 2, hype: 0 });
    expect((await game.sounds()).filter((x) => x === 'kaching')).toHaveLength(3);
    await expect(page.locator('#bag')).toContainText('3/12');
  });

  test('swag only collectable inside its own venue', async ({ game }) => {
    await game.enter('aria');
    await game.eval(() => { const S = window.__swag.state, s = S.swag.find((x) => x.venue === 'mgm'); S.p.x = s.x; S.p.y = s.y; });
    await game.tick(0.1);
    expect(await game.state((S) => S.bag.length)).toBe(0);
  });

  test('booths restock 20-40s after a grab', async ({ game }) => {
    await game.enter('aria');
    await game.grab('aria', 2, 3);
    expect(await game.state((S) => S.swag.filter((x) => x.venue === 'aria').length)).toBe(3);
    await game.tick(41, false);
    expect(await game.state((S) => S.swag.filter((x) => x.venue === 'aria').length)).toBe(5);
  });

  test('bag caps at 12', async ({ game }) => {
    await game.fillBag(Array(12).fill('Sticker'));
    await game.enter('mgm');
    await game.grab('mgm', 1);
    const s = await game.state((S) => ({ bag: S.bag.length, left: S.swag.filter((x) => x.venue === 'mgm').length, msg: S.msg }));
    expect(s).toEqual({ bag: 12, left: 6, msg: expect.stringMatching(/Bag full/) });
  });

  test('grabbing 4 items within 8s raises hype and spawns staff', async ({ game }) => {
    await game.enter('venetian');
    await game.clearSounds();
    await game.grab('venetian', 4, 0.2);
    const s = await game.state((S) => ({ hype: S.hype, staff: S.staff.length, inside: S.staff[0]?.inside?.id }));
    expect(s).toEqual({ hype: 1, staff: 1, inside: 'venetian' });
    expect(await game.sounds()).toContain('alarm');
  });

  test('hype caps at 5 stars', async ({ game }) => {
    await game.enter('venetian');
    await game.eval(() => { const S = window.__swag.state; for (let i = 0; i < 30; i++) { S.grabTimes = [S.t, S.t, S.t, S.t]; } });
    // Force via grabbing repeatedly with restocks
    for (let round = 0; round < 8; round++) {
      await game.eval(() => { const S = window.__swag.state; S.p.stun = 0; S.bag = []; S.staff.forEach((st) => { st.x = -5000; }); });
      await game.eval(() => { const g = window.__swag, v = g.VENUES.find((x) => x.id === 'venetian'); for (let i = 0; i < 4; i++) g.state.swag.push({ venue: 'venetian', x: v.x + 100 + i * 10, y: v.y + 100, type: g.SWAG_TYPES[0], bob: 0 }); });
      await game.grab('venetian', Infinity, 0.02);
    }
    expect(await game.state((S) => S.hype)).toBe(5);
  });
});

test.describe('banking', () => {
  test('locker banks bag value with fanfare', async ({ game }) => {
    await game.fillBag(['Hoodie', 'Socks', 'Credits Card']); // 50 + 20 + 75
    await game.enter('hotel');
    await game.clearSounds();
    await game.eval(() => { const g = window.__swag; g.state.p.x = g.LOCKER.x; g.state.p.y = g.LOCKER.y; });
    await game.tick(0.1);
    expect(await game.state((S) => ({ banked: S.banked, bag: S.bag.length }))).toEqual({ banked: 145, bag: 0 });
    await game.page.waitForTimeout(1000); // ka-chings are staggered in real time
    const snd = await game.sounds();
    expect(snd).toContain('bank');
    expect(snd.filter((x) => x === 'kaching')).toHaveLength(3);
    await expect(game.page.locator('#score')).toHaveText('$145');
  });

  test('full bag earns a 50% bonus', async ({ game }) => {
    await game.fillBag(Array(12).fill('Hoodie'));
    await game.enter('hotel');
    await game.eval(() => { const g = window.__swag; g.state.p.x = g.LOCKER.x; g.state.p.y = g.LOCKER.y; });
    await game.tick(0.1);
    expect(await game.state((S) => S.banked)).toBe(900);
  });

  test('empty bag at locker does nothing', async ({ game }) => {
    await game.enter('hotel');
    await game.eval(() => { const g = window.__swag; g.state.p.x = g.LOCKER.x; g.state.p.y = g.LOCKER.y; });
    await game.tick(0.5);
    expect(await game.state((S) => S.banked)).toBe(0);
    expect(await game.sounds()).not.toContain('bank');
  });
});

test.describe('booth staff & throwing swag', () => {
  const spawnStaff = (game, n = 1, offset = 250) => game.eval(([n, off]) => {
    const S = window.__swag.state;
    for (let i = 0; i < n; i++) {
      S.hype++;
      S.staff.push({ x: S.p.x + off, y: S.p.y + i * 30, inside: S.p.inside, dir: 0, step: 0, daze: 0, spin: 0 });
    }
  }, [n, offset]);

  test.beforeEach(async ({ game }) => { await game.enter('mgm'); await game.eval(() => { const S = window.__swag.state, v = S.p.inside; S.p.x = v.x + 150; S.p.y = v.y + 400; S.swag = S.swag.filter((s) => s.venue !== 'mgm'); }); });

  test('staff chase the player', async ({ game }) => {
    await spawnStaff(game, 1, 300);
    const d0 = await game.state((S) => Math.hypot(S.staff[0].x - S.p.x, S.staff[0].y - S.p.y));
    await game.tick(0.5);
    const d1 = await game.state((S) => Math.hypot(S.staff[0].x - S.p.x, S.staff[0].y - S.p.y));
    expect(d1).toBeLessThan(d0 - 80);
  });

  test('getting caught costs 2 items and stuns', async ({ game }) => {
    await game.fillBag(['Hoodie', 'Socks', 'Sticker']);
    await spawnStaff(game, 1, 60);
    await game.tick(1);
    const s = await game.state((S) => ({ bag: S.bag.length, stunned: S.p.stun > 0 || S.msg.includes('One per attendee') }));
    expect(s).toEqual({ bag: 1, stunned: true });
    expect(await game.sounds()).toContain('grabbed');
  });

  test('throwing with an empty bag only shows a hint', async ({ game }) => {
    await spawnStaff(game);
    await game.press(' ');
    expect(await game.state((S) => ({ proj: S.projectiles.length, msg: S.msg }))).toEqual({ proj: 0, msg: expect.stringMatching(/nothing to throw/) });
  });

  test('thrown swag distracts staff, lowers hype, and they leave', async ({ game }) => {
    await game.fillBag(['Credits Card', 'Sticker', 'Hoodie']);
    await spawnStaff(game, 1, 250);
    await game.clearSounds();
    await game.press(' ');
    let s = await game.state((S) => ({ proj: S.projectiles.length, bag: S.bag.map((t) => t.name) }));
    expect(s.proj).toBe(1);
    expect(s.bag).toEqual(['Credits Card', 'Hoodie']); // cheapest (Sticker) thrown
    await game.tick(0.6);
    s = await game.state((S) => ({ dazed: S.staff[0]?.daze > 0, hype: S.hype, escaped: S.escaped, msg: S.msg }));
    expect(s).toEqual({ dazed: true, hype: 0, escaped: 1, msg: expect.stringMatching(/escaped/) });
    expect(await game.sounds()).toEqual(expect.arrayContaining(['throw', 'bonk']));
    await game.tick(3.2);
    expect(await game.state((S) => S.staff.length)).toBe(0);
  });

  test('throws home in on a moving target', async ({ game }) => {
    await game.fillBag(['Sticker']);
    await spawnStaff(game, 1, 300);
    await game.press(' ');
    await game.eval(() => { const st = window.__swag.state.staff[0]; st.y -= 120; }); // sidestep after release
    await game.tick(0.8);
    expect(await game.state((S) => S.escaped)).toBe(1);
  });

  test('distracted staff cannot catch you', async ({ game }) => {
    await game.fillBag(['Hoodie', 'Hoodie']);
    await spawnStaff(game, 1, 200);
    await game.press(' ');
    await game.tick(0.5);
    await game.eval(() => { const S = window.__swag.state; S.staff[0].x = S.p.x + 5; S.staff[0].y = S.p.y; });
    await game.tick(1);
    expect(await game.state((S) => S.bag.length)).toBe(1);
  });

  test('throw cooldown prevents spamming', async ({ game }) => {
    await game.fillBag(['Sticker', 'Sticker', 'Sticker']);
    await game.page.keyboard.press(' ');
    await game.page.keyboard.press(' ');
    await game.tick(1 / 60);
    await game.page.keyboard.press(' ');
    await game.tick(1 / 60);
    expect(await game.state((S) => S.bag.length)).toBe(2);
    await game.tick(0.4);
    await game.press(' ');
    expect(await game.state((S) => S.bag.length)).toBe(1);
  });

  test('throw with no staff goes the way you face and expires', async ({ game, page }) => {
    await game.fillBag(['Socks']);
    await page.keyboard.down('ArrowRight'); await game.tick(0.1); await page.keyboard.up('ArrowRight');
    await game.press(' ');
    const p = await game.state((S) => ({ vx: S.projectiles[0].vx, vy: S.projectiles[0].vy, bag: S.bag.length }));
    expect(p.vx).toBeGreaterThan(600); expect(Math.abs(p.vy)).toBeLessThan(1);
    expect(p.bag).toBe(0);
    await game.tick(1.2);
    expect(await game.state((S) => S.projectiles.length)).toBe(0);
  });

  test('with 3 staff, one hit leaves 2 chasing', async ({ game }) => {
    await game.fillBag(['Sticker', 'Sticker']);
    await spawnStaff(game, 3, 300);
    await game.press(' ');
    await game.tick(0.7);
    const s = await game.state((S) => ({ hype: S.hype, active: S.staff.filter((x) => !x.daze).length }));
    expect(s).toEqual({ hype: 2, active: 2 });
  });

  test('F also throws', async ({ game }) => {
    await game.fillBag(['Sticker']);
    await game.press('f');
    expect(await game.state((S) => S.projectiles.length)).toBe(1);
  });

  test('staff follow you through doors', async ({ game }) => {
    await spawnStaff(game, 1, 400);
    await game.eval(() => { const S = window.__swag.state, d = S.p.inside.door; S.p.x = d.x + 40; S.p.y = d.y; });
    await game.press('e');
    await game.tick(3);
    expect(await game.state((S) => S.staff[0].inside)).toBeNull();
  });

  test('hype decays over time', async ({ game }) => {
    await spawnStaff(game, 2, 3000); // far away so they never catch us
    await game.eval(() => { window.__swag.state.staff.forEach((s) => { s.inside = 'elsewhere'; s.wait = -1e9; }); });
    await game.tick(19, false);
    expect(await game.state((S) => S.hype)).toBe(1);
    await game.tick(19, false);
    expect(await game.state((S) => S.hype)).toBe(0);
  });
});

test.describe('the Strip', () => {
  test('getting hit by a car stuns, drops up to 3 items, honks', async ({ game }) => {
    await game.fillBag(['Hoodie', 'Hoodie', 'Hoodie', 'Hoodie', 'Hoodie']);
    await game.eval(() => {
      const g = window.__swag, S = g.state;
      S.peds = []; S.cars = [{ x: g.BLVD_X + 40, y: 3000, vy: -250, w: 36, h: 64, color: '#e03a3a', kind: 'car' }];
      S.p.x = g.BLVD_X + 40; S.p.y = 2950;
    });
    await game.tick(0.3);
    const s = await game.state((S) => ({ bag: S.bag.length, hits: S.hits, stun: S.p.stun > 0 }));
    expect(s).toEqual({ bag: 2, hits: 1, stun: true });
    expect(await game.sounds()).toContain('honk');
  });

  test('cars cannot hit you indoors', async ({ game }) => {
    await game.enter('forum');
    await game.eval(() => { const S = window.__swag.state; S.cars = [{ x: S.p.x, y: S.p.y + 20, vy: -250, w: 36, h: 64, color: '#e03a3a', kind: 'car' }]; });
    await game.tick(0.5);
    expect(await game.state((S) => S.hits)).toBe(0);
  });

  test('traffic wraps around the map', async ({ game }) => {
    await game.eval(() => { const S = window.__swag.state; S.cars = [{ x: 1190, y: 10, vy: -300, w: 36, h: 64, color: '#fff', kind: 'car' }]; });
    await game.tick(1, false);
    expect(await game.state((S) => S.cars[0].y)).toBeGreaterThan(7000);
  });

  test('coffee boosts and respawns', async ({ game }) => {
    await game.eval(() => { const S = window.__swag.state, c = S.coffee[0]; S.cars = []; S.p.x = c.x; S.p.y = c.y; });
    await game.tick(0.05);
    expect(await game.state((S) => ({ boost: S.p.boost > 5, n: S.coffee.length }))).toEqual({ boost: true, n: 9 });
    expect(await game.sounds()).toContain('coffee');
    await game.tick(16, false);
    expect(await game.state((S) => S.coffee.length)).toBe(10);
  });

  test('shuttle teleports to another stop without bouncing back', async ({ game }) => {
    await game.eval(() => { const g = window.__swag, S = g.state; S.cars = []; S.peds = []; S.p.x = g.SHUTTLES[0].x; S.p.y = g.SHUTTLES[0].y; });
    await game.tick(1 / 60);
    const s = await game.eval(() => { const g = window.__swag, p = g.state.p; return { d0: Math.hypot(p.x - g.SHUTTLES[0].x, p.y - g.SHUTTLES[0].y), blocked: g.blocked(p.x, p.y) }; });
    expect(s.d0).toBeGreaterThan(1000);
    expect(s.blocked).toBe(false);
    expect(await game.sounds()).toContain('shuttle');
    const pos = await game.state((S) => ({ x: S.p.x, y: S.p.y }));
    await game.tick(1);
    expect(await game.state((S) => ({ x: S.p.x, y: S.p.y }))).toEqual(pos);
  });
});

test.describe('end of day', () => {
  test('day ends at 6 PM with results and best score', async ({ game, page }) => {
    await game.eval(() => { const S = window.__swag.state; S.banked = 420; S.bag = [window.__swag.SWAG_TYPES[0]]; });
    await game.tick(301, false);
    expect(await game.state((S) => S.running)).toBe(false);
    await expect(page.locator('#overlay')).toBeVisible();
    await expect(page.locator('#overlay h1')).toContainText('$420');
    await expect(page.locator('#overlay')).toContainText('1 unbanked');
    await expect(page.locator('#best')).toHaveText('Best haul: $420');
    expect(await page.evaluate(() => localStorage.getItem('swagrush.best'))).toBe('420');
  });

  test('hitting all 7 venues earns the tour bonus', async ({ game, page }) => {
    await game.eval(() => { const S = window.__swag.state; S.banked = 100; for (const k in S.collected) S.collected[k] = 1; });
    await game.tick(301, false);
    await expect(page.locator('#overlay h1')).toContainText('$600');
  });

  test('best score is kept when a later run scores less', async ({ game, page }) => {
    await page.evaluate(() => localStorage.setItem('swagrush.best', '9999'));
    await game.tick(301, false);
    await expect(page.locator('#best')).toHaveText('Best haul: $9999');
  });

  test('restart resets state and ignores old timers', async ({ game, page }) => {
    await game.enter('aria');
    await game.grab('aria', 2, 3);
    await game.tick(301, false);
    await page.click('#start');
    await page.evaluate(() => window.__swag.pause(true));
    const s = await game.state((S) => ({ t: S.t, bag: S.bag.length, banked: S.banked, timers: S.timers.length, aria: S.swag.filter((x) => x.venue === 'aria').length, running: S.running }));
    expect(s).toEqual({ t: 0, bag: 0, banked: 0, timers: 0, aria: 5, running: true });
    await game.tick(45, false);
    expect(await game.state((S) => S.swag.filter((x) => x.venue === 'aria').length)).toBe(5);
    await expect(page.locator('#hud')).toBeVisible();
  });

  test('Enter key restarts after game over', async ({ game, page }) => {
    await game.tick(301, false);
    await page.keyboard.press('Enter');
    expect(await game.state((S) => ({ running: S.running, t: S.t < 1 }))).toEqual({ running: true, t: true });
  });
});

test.describe('audio', () => {
  test('audio context is running and M toggles mute', async ({ game, page }) => {
    expect(await game.eval(() => window.__swag.Sound.muted)).toBe(false);
    await page.keyboard.press('m');
    expect(await game.eval(() => window.__swag.Sound.muted)).toBe(true);
    await game.tick(1 / 60);
    await expect(page.locator('#sound')).toHaveText('🔇 M');
    await page.keyboard.press('m');
    expect(await game.eval(() => window.__swag.Sound.muted)).toBe(false);
  });

  test('every sound effect plays without throwing', async ({ game }) => {
    const r = await game.eval(() => {
      const S = window.__swag.Sound;
      for (const k of ['kaching', 'throw', 'bonk', 'honk', 'grabbed', 'alarm', 'coffee', 'door', 'shuttle']) S[k]();
      S.bank(5);
      return true;
    });
    expect(r).toBe(true);
    await game.page.waitForTimeout(1200);
  });

  test('ka-ching is a clack followed by a bright ringing bell', async ({ game }) => {
    const a = await game.eval(async () => {
      const x = await window.__swag.Sound.renderOffline('kaching', 1.2);
      const rms = (from, to) => { let s = 0; const a = Math.floor(from * 44100), b = Math.floor(to * 44100); for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };
      // zero-crossing rate during the ring ~ pitch (2093Hz bell -> ~4186 crossings/s)
      let zc = 0; const a0 = Math.floor(0.2 * 44100), b0 = Math.floor(0.4 * 44100);
      for (let i = a0 + 1; i < b0; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) zc++;
      return { clack: rms(0, 0.05), ring: rms(0.15, 0.35), tail: rms(1.0, 1.15), zcPerSec: zc / 0.2, peak: Math.max(...x.map(Math.abs)) };
    });
    console.log('ka-ching analysis', JSON.stringify(a));
    expect(a.clack).toBeGreaterThan(0.02);       // mechanical "ka"
    expect(a.ring).toBeGreaterThan(0.02);        // "ching" bell rings out
    expect(a.tail).toBeLessThan(a.ring / 5);     // and decays
    expect(a.zcPerSec).toBeGreaterThan(3000);    // bright (>1.5kHz) bell
    expect(a.peak).toBeLessThan(1.0);            // no clipping
  });

  test('higher-value swag rings at a higher pitch', async ({ game }) => {
    const [lo, hi] = await game.eval(async () => {
      const zc = async (pitch) => { const x = await window.__swag.Sound.renderOffline('kaching', 0.5, pitch); let n = 0; for (let i = Math.floor(0.2 * 44100); i < Math.floor(0.4 * 44100); i++) if ((x[i - 1] < 0) !== (x[i] < 0)) n++; return n; };
      return [await zc(0.92 + 5 / 300), await zc(0.92 + 75 / 300)];
    });
    expect(hi).toBeGreaterThan(lo);
  });

  test('every effect produces sound and none clip', async ({ game }) => {
    const r = await game.eval(async () => {
      const out = {};
      for (const k of ['kaching', 'throw', 'bonk', 'honk', 'grabbed', 'alarm', 'coffee', 'door', 'shuttle']) {
        const x = await window.__swag.Sound.renderOffline(k, 1.0);
        out[k] = Math.max(...x.map(Math.abs));
      }
      return out;
    });
    for (const [k, peak] of Object.entries(r)) { expect(peak, k).toBeGreaterThan(0.01); expect(peak, k).toBeLessThan(1.0); }
  });
});

test.describe('rendering', () => {
  const sample = (page) => page.evaluate(() => {
    const c = document.getElementById('game'), x = c.getContext('2d');
    const d = x.getImageData(0, 0, c.width, c.height).data, colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 997) colors.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`);
    return colors.size;
  });

  test('street, every venue interior, hotel and night all draw', async ({ game, page }) => {
    await game.tick(0.1);
    expect(await sample(page)).toBeGreaterThan(20);
    for (const id of ['wynn', 'encore', 'venetian', 'forum', 'aria', 'mgm', 'mandalay', 'hotel']) {
      await game.enter(id);
      await game.tick(0.1);
      expect(await sample(page), id).toBeGreaterThan(10);
      await game.press('e');
    }
    await game.eval(() => { window.__swag.state.t = 280; });
    await game.tick(0.1);
    expect(await sample(page)).toBeGreaterThan(10);
  });

  test('canvas follows window size', async ({ game, page }) => {
    await page.setViewportSize({ width: 900, height: 600 });
    await expect.poll(() => page.evaluate(() => ({ w: document.getElementById('game').width / devicePixelRatio, h: document.getElementById('game').height / devicePixelRatio }))).toEqual({ w: 900, h: 600 });
    await game.tick(0.05);
  });

  test('a frame renders in under 16ms on average', async ({ game }) => {
    await game.eval(() => { const S = window.__swag.state; S.p.x = 1300; S.p.y = 3000; S.t = 250; });
    const ms = await game.eval(() => { const t0 = performance.now(); window.__swag.tick(1 / 60, 120, true); return (performance.now() - t0) / 120; });
    console.log(`avg update+draw: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(16);
  });
});

test.describe('soak', () => {
  for (const seed of [1, 7, 42]) {
    test.describe(`seed ${seed}`, () => {
      test.use({ seed });
      test('random-input bot plays a full day without breaking invariants', async ({ game }) => {
        const r = await game.eval(() => {
          const g = window.__swag, S = g.state, errs = [];
          const send = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key }));
          const dirs = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'];
          let lastBanked = 0, frame = 0, held = [];
          const doors = [...g.VENUES, g.HOTEL];
          while (S.running && frame < 30000) {
            if (frame % 30 === 0) {
              held.forEach((k) => send('keyup', k));
              held = dirs.filter(() => Math.random() < 0.35); held.forEach((k) => send('keydown', k));
              if (Math.random() < 0.15) { send('keydown', 'e'); send('keyup', 'e'); }
              if (Math.random() < 0.08) { send('keydown', ' '); send('keyup', ' '); }
            }
            if (frame % 600 === 0) { // hop to a random door to exercise interiors
              S.p.inside = null;
              const b = doors[Math.floor(Math.random() * doors.length)];
              S.p.x = b.door.x + (b.x > g.BLVD_X ? -40 : 40); S.p.y = b.door.y;
            }
            if (frame % 200 === 100 && S.p.inside && S.p.inside.id) { // walk onto swag
              const s = S.swag.find((x) => x.venue === S.p.inside.id); if (s) { S.p.x = s.x; S.p.y = s.y; }
            }
            if (frame % 300 === 150 && S.bag.length >= 2) { // go bank: walk in through the hotel door, then to the locker
              S.p.inside = null; S.p.x = g.HOTEL.door.x - 40; S.p.y = g.HOTEL.door.y; S.p.stun = 0;
              send('keydown', 'e'); send('keyup', 'e'); g.tick(1 / 30, 1, false);
              if (S.p.inside === g.HOTEL) { S.p.x = g.LOCKER.x; S.p.y = g.LOCKER.y; }
            }
            g.tick(1 / 30, 1, frame % 15 === 0);
            frame++;
            const p = S.p;
            if (![p.x, p.y, p.dir, S.banked].every(Number.isFinite)) errs.push(`NaN at ${frame}`);
            if (S.bag.length > g.BAG_MAX) errs.push(`bag overflow ${S.bag.length}`);
            if (S.hype < 0 || S.hype > 5) errs.push(`hype ${S.hype}`);
            if (S.banked < lastBanked) errs.push('banked decreased');
            lastBanked = S.banked;
            if (S.staff.filter((s) => !s.daze).length > S.hype) errs.push(`active staff ${S.staff.length} > hype ${S.hype}`);
            if (p.inside) { const b = p.inside; if (p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) errs.push(`escaped walls of ${b.name} at ${frame}`); }
            else if (p.x < 0 || p.y < 0 || p.x > g.W || p.y > g.H) errs.push(`out of world at ${frame}`);
            else if (g.blocked(p.x, p.y) && p.stun <= 0) errs.push(`stuck in building at ${Math.round(p.x)},${Math.round(p.y)} frame ${frame}`);
            if (S.particles.length > 3000) errs.push('particle leak');
            if (errs.length > 5) break;
          }
          held.forEach((k) => send('keyup', k));
          return { errs: [...new Set(errs)].slice(0, 5), running: S.running, banked: S.banked, hits: S.hits, thrown: S.thrown, frames: frame, collected: Object.values(S.collected).reduce((a, b) => a + b, 0) };
        });
        console.log(`seed ${seed}:`, JSON.stringify(r));
        expect(r.errs).toEqual([]);
        expect(r.running).toBe(false); // the day completed
        expect(r.collected).toBeGreaterThan(0);
        expect(r.banked).toBeGreaterThan(0);
        await expect(game.page.locator('#overlay')).toBeVisible();
      });
    });
  }
});

test.describe('real-input playthrough', () => {
  test('walk, collect at two venues, cross the Strip and bank — keyboard only', async ({ game, page }) => {
    test.setTimeout(120_000);
    await game.eval(() => { window.__swag.state.cars = []; }); // deterministic crossing; traffic is covered elsewhere
    // In-page autopilot: presses arrow keys toward a target each frame, no teleports.
    await game.eval(() => {
      const g = window.__swag, S = g.state;
      const held = new Set();
      const set = (k, on) => { if (on && !held.has(k)) { held.add(k); window.dispatchEvent(new KeyboardEvent('keydown', { key: k })); } if (!on && held.has(k)) { held.delete(k); window.dispatchEvent(new KeyboardEvent('keyup', { key: k })); } };
      window.__walkTo = (x, y, maxSec = 40) => {
        for (let f = 0; f < maxSec * 60; f++) {
          const dx = x - S.p.x, dy = y - S.p.y;
          if (Math.abs(dx) < 6 && Math.abs(dy) < 6) break;
          set('ArrowRight', dx > 5); set('ArrowLeft', dx < -5); set('ArrowDown', dy > 5); set('ArrowUp', dy < -5); set('Shift', true);
          g.tick(1 / 60, 1, f % 10 === 0);
        }
        ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Shift'].forEach((k) => set(k, false));
        g.tick(1 / 60, 1, true);
        return Math.hypot(x - S.p.x, y - S.p.y);
      };
      window.__pressE = () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' })); window.dispatchEvent(new KeyboardEvent('keyup', { key: 'e' })); g.tick(1 / 60, 1, true); };
      window.__route = (b) => { // waypoints from current street position to outside b's door, via the sidewalk
        const west = b.x < g.BLVD_X, sideX = west ? g.BLVD_X - 60 : g.BLVD_X + g.BLVD_W + 60;
        return [[sideX, S.p.y], [sideX, b.door.y], [b.door.x + (west ? 40 : -40), b.door.y]];
      };
    });
    const visit = async (id) => {
      const missed = await game.eval((id) => {
        const g = window.__swag, S = g.state, b = id === 'hotel' ? g.HOTEL : g.VENUES.find((v) => v.id === id);
        const out = [];
        for (const [x, y] of window.__route(b)) out.push(window.__walkTo(x, y));
        window.__pressE();
        return { off: Math.max(...out), inside: S.p.inside === b };
      }, id);
      expect(missed.inside, `entered ${id}`).toBe(true);
    };
    // Collect until the bag holds `target` items; throws swag (Space) at any booth staff that shows up.
    const collectUntil = async (target) => game.eval((target) => {
      const g = window.__swag, S = g.state, id = S.p.inside.id;
      const defend = () => {
        for (let k = 0; k < 10 && S.staff.some((st) => !st.daze && st.inside === S.p.inside); k++) {
          if (!S.bag.length) break;
          window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })); window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
          g.tick(1 / 60, 40, false);
        }
      };
      for (let guard = 0; S.bag.length < target && guard < 30; guard++) {
        defend();
        const s = S.swag.filter((x) => x.venue === id).sort((a, b) => Math.hypot(a.x - S.p.x, a.y - S.p.y) - Math.hypot(b.x - S.p.x, b.y - S.p.y))[0];
        if (!s) g.tick(1 / 60, 60, false); else window.__walkTo(s.x, s.y, 10);
        defend();
      }
      return S.bag.length;
    }, target);
    const leave = () => game.eval(() => { const S = window.__swag.state, b = S.p.inside; window.__walkTo(b.door.x + (b.x > window.__swag.BLVD_X ? 30 : -30), b.door.y); window.__pressE(); return S.p.inside; });

    await visit('mandalay');
    expect(await collectUntil(3)).toBeGreaterThanOrEqual(3);
    expect(await leave()).toBeNull();

    await visit('mgm'); // across the Strip
    expect(await collectUntil(6)).toBeGreaterThanOrEqual(6);
    expect(await leave()).toBeNull();

    await visit('hotel');
    const before = await game.state((S) => S.bag.reduce((a, t) => a + t.pts, 0));
    await game.eval(() => window.__walkTo(window.__swag.LOCKER.x, window.__swag.LOCKER.y));
    const s = await game.state((S) => ({ banked: S.banked, bag: S.bag.length, mandalay: S.collected.mandalay, mgm: S.collected.mgm, hype: S.hype, thrown: S.thrown, escaped: S.escaped }));
    console.log('playthrough', JSON.stringify(s));
    expect(s).toMatchObject({ banked: before, bag: 0 });
    expect(s.mandalay).toBeGreaterThanOrEqual(3);
    expect(s.mgm).toBeGreaterThanOrEqual(3);
    expect(s.thrown).toBe(s.escaped); // every throw aimed at staff landed
    expect(before).toBeGreaterThan(0);
    const kachings = (await game.sounds()).filter((x) => x === 'kaching').length;
    expect(kachings).toBeGreaterThanOrEqual(s.mandalay + s.mgm); // one per pickup (+ bank / hit chimes)
  });
});
