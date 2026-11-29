import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { ENCOUNTERS } from '../src/content.ts';
import { cardSpec, legalTargets, reduce, startBattle, targetEnemies, type Command, type Target } from '../src/rules.ts';
import { activeEncounter, attachCharm, battleWon, newRun, pickReward } from '../src/run.ts';
import { winningExpedition } from './policy.ts';

async function seed(page: Page, value: number): Promise<void> {
  await page.addInitScript((run) => {
    if (sessionStorage.getItem('rimewake-fixture')) return;
    sessionStorage.setItem('rimewake-fixture', '1');
    localStorage.setItem('rimewake-run-v1', JSON.stringify(run));
    localStorage.setItem('rimewake-muted', 'true');
  }, newRun(value));
}

function aimValue(target: Target): string {
  return typeof target === 'string' ? target : 'row' in target ? 'row:' + target.row : 'enemy:' + target.enemy;
}

async function command(page: Page, request: Command): Promise<void> {
  await expect(page.locator('#game')).not.toHaveClass(/busy/);
  if (request.kind === 'cast') {
    await page.locator('[data-card="' + request.card + '"]').click();
    await page.locator('[data-aim="' + aimValue(request.target) + '"]').click();
  } else {
    await page.locator('[data-action="' + request.kind + '"]').click();
  }
}

async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('html')).toHaveClass(/webgl/);
  await page.waitForFunction(() => {
    const current = document.querySelector<HTMLCanvasElement>('#stage')?.dataset.backdrop;
    return current && document.documentElement.style.getPropertyValue('--backdrop').includes(current);
  });
  await page.waitForFunction(() => [...document.images].every((image) => image.complete && image.naturalWidth > 0));
  await expect(page.locator('.combat-float')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
}

test('completes five fights from the production UI with rewards, charms, and a restarted checkpoint', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.status() >= 400) errors.push(response.status() + ' ' + url.href);
    if (url.pathname.endsWith('.webp') && (!url.pathname.startsWith('/rimewake/art/')
      || (response.status() !== 304 && !response.headers()['content-type']?.startsWith('image/')))) {
      errors.push('Invalid image response ' + response.status() + ' ' + url.href);
    }
  });
  const route = winningExpedition(17);

  await seed(page, 17);
  await page.goto('./');
  await capture(page, info, '01-title');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'The Frostroad' })).toBeVisible();
  await capture(page, info, '02-route');

  for (const ride of route.battles) {
    const { encounter, commands, hp } = ride;
    const name = ENCOUNTERS[encounter].name;
    await page.getByRole('button', { name: 'Travel to ' + name }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page.locator('[data-slot]')).toHaveCount(6);
    await expect(page.locator('[data-card]')).toHaveCount(5);
    const openingHand = await page.locator('[data-card]').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-card')));
    if (encounter === 0) {
      await capture(page, info, '03-battle');
      await page.locator('[data-card]').first().click();
      await expect(page.locator('[data-aim].legal').first()).toBeVisible();
      await capture(page, info, '04-targeting');
      await page.keyboard.press('Escape');
      await expect(page.locator('.spell-card.selected')).toHaveCount(0);
      await command(page, commands[0]);
      await page.reload();
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.locator('.battle-screen')).toHaveAttribute('data-beat', '0');
      expect(await page.locator('[data-card]').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-card')))).toEqual(openingHand);
    }
    for (const move of commands) await command(page, move);
    if (encounter === 4) {
      await expect(page.getByRole('heading', { name: 'Expedition Won' })).toBeVisible();
      await expect(page.locator('.result-hp')).toContainText(String(hp));
      await capture(page, info, '08-victory');
      continue;
    }
    await expect(page.getByRole('heading', { name: 'Choose a Spell' })).toBeVisible();
    await expect(page.locator('.mini-ward')).toContainText(String(hp));
    await expect(page.locator('[data-reward]')).toHaveCount(3);
    if (encounter === 0) {
      await capture(page, info, '05-reward');
      await page.reload();
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.getByRole('heading', { name: 'Choose a Spell' })).toBeVisible();
    }
    await page.locator('[data-reward="' + route.rewards[encounter] + '"]').click();
    if (encounter === 1 || encounter === 3) {
      const choice = route.charms[encounter === 1 ? 0 : 1];
      await page.getByRole('button', { name: 'Travel to Charm Shrine' }).click();
      await expect(page.locator('[data-charm]')).toHaveCount(3);
      await page.locator('[data-charm="' + choice.charm + '"]').click();
      await page.locator('[data-charm-card="' + choice.card + '"]').click();
      await expect(page.getByRole('button', { name: 'Attach Charm' })).toBeEnabled();
      await capture(page, info, encounter === 1 ? '06-shrine' : '07-shrine');
      await page.getByRole('button', { name: 'Attach Charm' }).click();
    }
  }

  await page.getByRole('button', { name: 'New Expedition' }).click();
  await expect(page.getByRole('button', { name: 'Travel to Ridge Gate' })).toBeVisible();
  expect(errors).toEqual([]);
  await info.attach('route-results', { body: JSON.stringify(route.battles.map(({ encounter, beats, hp }) => ({ encounter, beats, hp }))), contentType: 'application/json' });
});

test('a damage-first run can lose and clears the checkpoint', async ({ page }, info) => {
  let run = newRun(29);
  await seed(page, run.seed);
  await page.goto('./');
  await page.getByRole('button', { name: 'Continue' }).click();

  let defeatedAt = -1;
  for (const encounter of [0, 1, 2]) {
    expect(activeEncounter(run)).toBe(encounter);
    await page.getByRole('button', { name: 'Travel to ' + ENCOUNTERS[encounter].name }).click();
    let state = startBattle(encounter, run.hp, run.deck, run.seed);
    for (let i = 0; !state.result && i < 90; i++) {
      const options = state.hand.flatMap((card) => {
        const spec = cardSpec(card);
        if (!spec.damage) return [];
        const damage = spec.damage * (spec.hits ?? 1);
        return legalTargets(state, card).map((target) => ({
          command: { kind: 'cast', card: card.id, target } satisfies Command,
          score: targetEnemies(state, target).reduce((sum, enemy) => {
            const required = enemy.hp + enemy.armor;
            return sum + Math.min(required, damage) + (damage >= required ? 2 : 0);
          }, 0),
        }));
      });
      const request: Command = options.sort((a, b) => b.score - a.score)[0]?.command ?? { kind: 'redraw' };
      state = reduce(state, request)!.state;
      await command(page, request);
    }
    if (state.result === 'defeat') {
      defeatedAt = encounter;
      break;
    }
    expect(state.result).toBe('victory');
    const spell = encounter === 0 ? 'auger' : 'hail';
    await page.locator('[data-reward="' + spell + '"]').click();
    run = pickReward(battleWon(run, state.hp)!, spell)!;
    if (encounter === 1) {
      await page.getByRole('button', { name: 'Travel to Charm Shrine' }).click();
      await page.locator('[data-charm="tooth"]').click();
      await page.locator('[data-charm-card="1"]').click();
      await page.getByRole('button', { name: 'Attach Charm' }).click();
      run = attachCharm(run, 'tooth', 1)!;
    }
  }
  expect(defeatedAt).toBe(2);
  await expect(page.getByRole('heading', { name: 'Ward Shattered' })).toBeVisible();
  await capture(page, info, '09-defeat');
  await page.getByRole('button', { name: 'Title Screen' }).click();
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
});

test('drag casting, keyboard targeting and bell timing work on desktop', async ({ page }) => {
  await seed(page, 17);
  await page.goto('./');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Travel to Ridge Gate' }).click();
  await page.getByRole('button', { name: /Call wave early/ }).click();
  await expect(page.locator('[data-enemy]')).toHaveCount(5);
  await expect(page.locator('.battle-screen')).toHaveAttribute('data-beat', '0');

  const card = page.getByRole('button', { name: /^Ice Splinter/ }).first();
  const enemy = page.getByRole('button', { name: /^Glacier Kite/ }).first();
  const start = await card.boundingBox();
  const end = await enemy.boundingBox();
  expect(start && end).toBeTruthy();
  await page.mouse.move(start!.x + start!.width / 2, start!.y + start!.height / 2);
  await page.mouse.down();
  await page.mouse.move(end!.x + end!.width / 2, end!.y + end!.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.battle-screen')).toHaveAttribute('data-beat', '1');
  await expect(page.locator('[data-enemy]')).toHaveCount(4);
  await page.keyboard.press('r');
  await expect(page.locator('.battle-screen')).toHaveAttribute('data-beat', '2');

  await page.keyboard.press('1');
  await expect(page.locator('.spell-card.selected')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.aim-focus').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.battle-screen')).toHaveAttribute('data-beat', '3');
});

test.describe('landscape touch', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test('shows readable controls and casts by tapping', async ({ page }, info) => {
    await seed(page, 17);
    await page.goto('./');
    await page.getByRole('button', { name: 'Continue' }).tap();
    await page.getByRole('button', { name: 'Travel to Ridge Gate' }).tap();
    await capture(page, info, '10-landscape-touch');
    await page.getByRole('button', { name: /^Ice Splinter/ }).first().tap();
    await page.getByRole('button', { name: /^Glacier Kite/ }).first().tap();
    await expect(page.locator('.battle-screen')).toHaveAttribute('data-beat', '1');
    await expect(page.locator('[data-enemy]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Settings' }).tap();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  });
});
