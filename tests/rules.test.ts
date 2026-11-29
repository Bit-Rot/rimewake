import assert from 'node:assert/strict';
import test from 'node:test';
import { ENEMIES } from '../src/content.ts';
import {
  WARD_MAX, cardSpec, canCallWave, legalTargets, reduce, rowEnemies, startBattle, type Battle, type Card, type Command,
} from '../src/rules.ts';
import { attachCharm, battleWon, newRun, pickReward } from '../src/run.ts';

const starter = newRun(17);
const first = (): Battle => startBattle(0, 40, starter.deck, starter.seed);
const redraw: Command = { kind: 'redraw' };
const wave: Command = { kind: 'wave' };

function hand(battle: Battle, ...cards: Card[]): Battle {
  return { ...battle, hand: cards };
}

test('a fresh battle deals a deterministic, independent hand and opens with active enemies', () => {
  const a = first(), b = first();
  assert.deepEqual(a, b);
  assert.equal(a.hand.length, 5);
  assert.equal(a.draw.length, 5);
  assert.equal(a.beats, 0);
  assert.equal(a.waveClock, 4);
  assert.deepEqual(a.enemies.map(({ kind, row, clock }) => [kind, row, clock]), [['kite', 0, 2], ['hound', 1, 3]]);
  a.hand[0].charm = 'tooth';
  assert.equal(b.hand[0].charm, undefined);
  assert.equal(starter.deck.find(({ id }) => id === a.hand[0].id)?.charm, undefined);
});

test('illegal targets and out-of-hand casts leave combat state untouched', () => {
  const state = hand(first(), { id: 70, spell: 'lance' }, { id: 71, spell: 'wardlight' });
  const occupied = reduce(state, wave)!.state;
  const snapshot = structuredClone(occupied);
  assert.equal(legalTargets(occupied, state.hand[0]).length, 2);
  const backEnemy = rowEnemies(occupied, 0)[1].id;
  assert.equal(reduce(occupied, { kind: 'cast', card: 70, target: { enemy: backEnemy } }), null);
  assert.equal(reduce(occupied, { kind: 'cast', card: 71, target: { row: 0 } }), null);
  assert.equal(reduce(occupied, { kind: 'cast', card: 100, target: 'ward' }), null);
  assert.deepEqual(occupied, snapshot);
});

test('Snow freezes the current beat and a second beat before the enemy can act', () => {
  const state = hand(first(), { id: 50, spell: 'hoarfrost' });
  state.enemies[0].clock = 1;
  const hit = reduce(state, { kind: 'cast', card: 50, target: { enemy: 1 } })!;
  assert.deepEqual(hit.events.map(({ kind }) => kind), ['cast', 'status']);
  assert.equal(hit.state.enemies[0].snow, 1);
  assert.equal(hit.state.enemies[0].clock, 1);
  const thawed = reduce(hit.state, redraw)!.state;
  assert.equal(thawed.enemies[0].snow, 0);
  assert.equal(thawed.enemies[0].clock, 1);
  const turn = reduce(thawed, redraw)!;
  assert.deepEqual(turn.events.filter((event) => event.kind === 'attack').map(({ id }) => id), [1, 2]);
  assert.equal(turn.state.enemies[0].clock, ENEMIES.kite.maxClock);
  assert.equal(turn.state.hp, 35);
  assert.equal(state.beats, 0);
});

test('block absorbs each enemy strike and turn processing ends immediately on ward defeat', () => {
  const state = first();
  state.hp = 1;
  state.guard = 2;
  state.enemies.forEach((enemy) => { enemy.clock = 1; });
  const result = reduce(state, redraw)!;
  assert.deepEqual(result.events, [
    { kind: 'bell', name: 'redraw' },
    { kind: 'attack', id: 1, damage: 0, absorbed: 2 },
    { kind: 'attack', id: 2, damage: 3, absorbed: 0 },
    { kind: 'result', result: 'defeat' },
  ]);
  assert.equal(result.state.hp, 0);
  assert.equal(result.state.waveClock, 4);
  assert.equal(reduce(result.state, redraw), null);
});

test('a lethal spell ends the battle before countdowns can damage the ward', () => {
  const state = hand(first(), { id: 60, spell: 'splinter' });
  state.enemies[0].clock = 1;
  state.enemies.pop();
  state.nextWave = 2;
  state.waveClock = null;
  const result = reduce(state, { kind: 'cast', card: 60, target: { enemy: 1 } })!;
  assert.deepEqual(result.events.map(({ kind }) => kind), ['cast', 'damage', 'death', 'result']);
  assert.equal(result.state.result, 'victory');
  assert.equal(result.state.hp, WARD_MAX);
});

test('uncharged redraw advances a beat, charged redraw is free, and reshuffling keeps each card', () => {
  let state = first();
  state = reduce(state, redraw)!.state;
  assert.equal(state.beats, 1);
  assert.equal(state.bell, 0);
  state.bell = 4;
  const next = reduce(state, redraw)!.state;
  assert.equal(next.beats, 1);
  assert.deepEqual(next.enemies, state.enemies);
  assert.equal(next.waveClock, state.waveClock);
  assert.equal(next.bell, 0);
  assert.deepEqual([...next.hand, ...next.draw, ...next.discard].map(({ id }) => id).sort((a,b) => a-b),
    starter.deck.map(({ id }) => id));
});

test('waves can overlap, early arrival commits no beat, and overflow deploys in order', () => {
  let state = startBattle(3, WARD_MAX, starter.deck, 4);
  for (let t = 0; t < 3; t++) state = reduce(state, redraw)!.state;
  assert.equal(state.enemies.length, 5);
  assert.equal(state.nextWave, 2);
  assert.equal(state.waveClock, 4);
  assert.equal(canCallWave(state), true);
  const early = reduce(state, wave)!;
  assert.equal(early.state.beats, 3);
  assert.equal(early.state.enemies.length, 6);
  assert.equal(early.state.pending.length, 1);
  assert.equal(early.state.pending[0].kind, 'hound');
  assert.equal(early.state.enemies.at(-1)?.clock, ENEMIES.keeper.maxClock);
  assert.equal(reduce(early.state, wave), null);
  early.state.enemies[0].hp = 1;
  const loaded = hand(early.state, { id: 65, spell: 'splinter' });
  const now = reduce(loaded, { kind: 'cast', card: 65, target: { enemy: 1 } })!.state;
  assert.equal(now.enemies.length, 6);
  assert.equal(now.pending.length, 0);
  assert.equal(now.enemies.at(-1)?.kind, 'hound');
  assert.equal(now.enemies.at(-1)?.clock, ENEMIES.hound.maxClock);
  assert.equal(now.waveClock, null);
  assert.ok([0, 1].every((row) => rowEnemies(now, row).length <= 3));
});

test('row spells hit in occupied slot order and a charm modifies only its card instance', () => {
  const state = hand(first(), { id: 75, spell: 'sleetline', charm: 'tooth' });
  const early = reduce(state, wave)!.state;
  const ids = rowEnemies(early, 0).map(({ id }) => id);
  const next = reduce(early, { kind: 'cast', card: 75, target: { row: 0 } })!;
  assert.deepEqual(next.events.filter((event) => event.kind === 'damage').map(({ id, amount }) => [id, amount]),
    ids.map((id) => [id, 4]));
  assert.equal(cardSpec({ id: 76, spell: 'sleetline' }).damage, 2);
  assert.equal(cardSpec(next.state.discard.at(-1)!).damage, 4);
});

test('Mend caps health and leaves the combat cycle for the rest of the fight', () => {
  const state = hand(first(), { id: 70, spell: 'mend' });
  state.hp = 39;
  const healed = reduce(state, { kind: 'cast', card: 70, target: 'ward' })!;
  assert.equal(healed.state.hp, 40);
  assert.equal(healed.state.spent[0].spell, 'mend');
  assert.equal(healed.state.discard.some(({ id }) => id === 70), false);
});

test('a route reward and a shrine commit one persistent, compatible change each', () => {
  const reward = battleWon({ ...starter, node: 1 }, 27)!;
  assert.equal(pickReward(reward, 'mend'), null);
  const shrine = pickReward(reward, 'hail')!;
  assert.equal(shrine.node, 2);
  assert.equal(shrine.hp, 27);
  const chosen = shrine.deck.at(-1)!;
  assert.equal(attachCharm(shrine, 'seal', chosen.id), null);
  const next = attachCharm(shrine, 'tooth', chosen.id)!;
  assert.equal(next.node, 3);
  assert.equal(next.deck.at(-1)?.charm, 'tooth');
  assert.equal(chosen.charm, undefined);
});
