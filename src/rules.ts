import {
  CHARMS, ENCOUNTERS, ENEMIES, SPELLS, type CharmId, type EnemyId, type Spell, type SpellId,
} from './content.ts';

export const WARD_MAX = 40;
export const GUARD_MAX = 12;
export const HAND_MAX = 5;
export const REDRAW_MAX = 4;

export interface Card {
  id: number;
  spell: SpellId;
  charm?: CharmId;
}
export interface Enemy {
  id: number;
  kind: EnemyId;
  row: number;
  hp: number;
  armor: number;
  snow: number;
  clock: number;
  actions: number;
}
interface Arrival {
  kind: EnemyId;
  row: number;
}
export interface Battle {
  encounter: number;
  rng: number;
  hp: number;
  guard: number;
  beats: number;
  bell: number;
  draw: Card[];
  hand: Card[];
  discard: Card[];
  spent: Card[];
  enemies: Enemy[];
  enemyId: number;
  nextWave: number;
  waveClock: number | null;
  pending: Arrival[];
  earlyUsed: boolean;
  result: 'victory' | 'defeat' | null;
}
export type Target = { enemy: number } | { row: number } | 'all' | 'ward';
export type Command = { kind: 'cast'; card: number; target: Target }
  | { kind: 'redraw' }
  | { kind: 'wave' };
export type BattleEvent =
  | { kind: 'cast'; card: number; spell: SpellId; targets: number[]; ward: boolean }
  | { kind: 'damage'; id: number; amount: number; absorbed: number }
  | { kind: 'status'; id: number; name: 'Snow' | 'Armor'; amount: number }
  | { kind: 'death'; id: number }
  | { kind: 'spawn'; id: number }
  | { kind: 'attack'; id: number; damage: number; absorbed: number }
  | { kind: 'ward'; name: 'Guard' | 'Heal'; amount: number }
  | { kind: 'bell'; name: 'redraw' | 'wave' }
  | { kind: 'result'; result: NonNullable<Battle['result']> };
export interface Transition {
  state: Battle;
  events: BattleEvent[];
}

export function charmFits(card: Card, charm: CharmId): boolean {
  const spell: Spell = SPELLS[card.spell];
  return !card.charm && Boolean(spell[CHARMS[charm].effect]);
}

export function cardSpec(card: Card): Spell {
  const spell: Spell = { ...SPELLS[card.spell] };
  if (card.charm) {
    const { effect, amount } = CHARMS[card.charm];
    spell[effect] = (spell[effect] ?? 0) + amount;
  }
  return spell;
}

function random(battle: Battle): number {
  let value = battle.rng;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  battle.rng = value >>> 0;
  return battle.rng / 4294967296;
}

function shuffle(cards: Card[], battle: Battle): Card[] {
  for (let end = cards.length - 1; end > 0; end--) {
    const swap = Math.floor(random(battle) * (end + 1));
    [cards[swap], cards[end]] = [cards[end], cards[swap]];
  }
  return cards;
}

function fillHand(battle: Battle): void {
  while (battle.hand.length < HAND_MAX) {
    if (!battle.draw.length) {
      if (!battle.discard.length) break;
      battle.draw = shuffle(battle.discard, battle);
      battle.discard = [];
    }
    battle.hand.push(battle.draw.pop()!);
  }
}

export function rowEnemies(battle: Battle, row: number): Enemy[] {
  return battle.enemies.filter((enemy) => enemy.row === row);
}

function fillBoard(battle: Battle, events: BattleEvent[]): void {
  while (battle.pending.length && battle.enemies.length < 6) {
    const { kind, row } = battle.pending.shift()!;
    const spec = ENEMIES[kind];
    const id = ++battle.enemyId;
    battle.enemies.push({
      id, kind, row: rowEnemies(battle, row).length < 3 ? row : 1 - row,
      hp: spec.hp, armor: 'armor' in spec ? spec.armor : 0, snow: 0,
      clock: spec.maxClock, actions: 0,
    });
    events.push({ kind: 'spawn', id });
  }
}

function deployWave(battle: Battle, events: BattleEvent[]): void {
  const waves = ENCOUNTERS[battle.encounter].waves;
  battle.pending = waves[battle.nextWave++].enemies.map((kind, index) => ({
    kind, row: index % 2,
  }));
  battle.waveClock = waves[battle.nextWave]?.delay ?? null;
  fillBoard(battle, events);
}

export function startBattle(encounter: number, hp: number, deck: Card[], seed: number): Battle {
  const rng = (seed ^ Math.imul(encounter + 1, 0x9e3779b9)) >>> 0;
  const battle: Battle = {
    encounter, hp, rng: rng || 1, guard: 0, beats: 0, bell: 0,
    draw: [], hand: [], discard: [], spent: [], enemies: [], enemyId: 0,
    nextWave: 0, waveClock: null, pending: [], earlyUsed: false, result: null,
  };
  battle.draw = shuffle(deck.map((card) => ({ ...card })), battle);
  fillHand(battle);
  deployWave(battle, []);
  return battle;
}

export function legalTargets(battle: Battle, card: Card): Target[] {
  if (battle.result) return [];
  const spell = cardSpec(card);
  const rows = [rowEnemies(battle, 0), rowEnemies(battle, 1)];
  switch (spell.target) {
    case 'ward': return ['ward'];
    case 'all': return battle.enemies.length ? ['all'] : [];
    case 'row': return rows.flatMap((enemies, row) => enemies.length ? [{ row }] : []);
    case 'front': return rows.flatMap((enemies) => enemies[0] ? [{ enemy: enemies[0].id }] : []);
    case 'enemy': return rows.flat().map((enemy) => ({ enemy: enemy.id }));
  }
}

export function sameTarget(left: Target, right: Target): boolean {
  if (typeof left === 'string' || typeof right === 'string') return left === right;
  if ('enemy' in left) return 'enemy' in right && left.enemy === right.enemy;
  return 'row' in right && left.row === right.row;
}

export function targetEnemies(battle: Battle, target: Target): Enemy[] {
  if (target === 'all') return [0, 1].flatMap((row) => rowEnemies(battle, row));
  if (target === 'ward') return [];
  if ('row' in target) return rowEnemies(battle, target.row);
  return battle.enemies.filter((enemy) => enemy.id === target.enemy);
}

export function canCallWave(battle: Battle): boolean {
  return !battle.result && battle.waveClock !== null && !battle.pending.length
    && battle.enemies.length < 6 && !battle.earlyUsed;
}

export function enemyIntent(enemy: Enemy): { hits: number[]; rally: boolean } {
  switch (enemy.kind) {
    case 'needle': return { hits: [enemy.actions % 2 ? 5 : 2], rally: false };
    case 'whitehart': return { hits: enemy.actions % 2 ? [3, 3] : [5], rally: false };
    case 'keeper': return { hits: [3], rally: true };
    default: return { hits: [ENEMIES[enemy.kind].attack], rally: false };
  }
}

function finish(battle: Battle, events: BattleEvent[]): boolean {
  if (battle.hp <= 0) battle.result = 'defeat';
  else if (!battle.enemies.length && !battle.pending.length && battle.waveClock === null) battle.result = 'victory';
  if (battle.result) events.push({ kind: 'result', result: battle.result });
  return Boolean(battle.result);
}

function cast(battle: Battle, card: Card, target: Target, events: BattleEvent[]): void {
  const spell = cardSpec(card);
  const enemies = targetEnemies(battle, target);
  events.push({ kind: 'cast', card: card.id, spell: card.spell, targets: enemies.map(({ id }) => id), ward: target === 'ward' });
  battle.hand = battle.hand.filter(({ id }) => id !== card.id);
  (spell.once ? battle.spent : battle.discard).push(card);
  if (spell.guard) {
    const amount = Math.min(spell.guard, GUARD_MAX - battle.guard);
    battle.guard += amount;
    events.push({ kind: 'ward', name: 'Guard', amount });
  }
  if (spell.heal) {
    const amount = Math.min(spell.heal, WARD_MAX - battle.hp);
    battle.hp += amount;
    events.push({ kind: 'ward', name: 'Heal', amount });
  }
  for (const enemy of enemies) {
    if (spell.damage) {
      const amount = spell.damage + (enemy.snow ? spell.snowyBonus ?? 0 : 0);
      for (let hit = 0; hit < (spell.hits ?? 1) && enemy.hp > 0; hit++) {
        const absorbed = Math.min(amount, enemy.armor);
        enemy.armor -= absorbed;
        enemy.hp = Math.max(0, enemy.hp - (amount - absorbed));
        events.push({ kind: 'damage', id: enemy.id, amount: amount - absorbed, absorbed });
      }
    }
    if (enemy.hp === 0) {
      battle.enemies = battle.enemies.filter(({ id }) => id !== enemy.id);
      events.push({ kind: 'death', id: enemy.id });
    } else if (spell.snow) {
      enemy.snow += spell.snow;
      events.push({ kind: 'status', id: enemy.id, name: 'Snow', amount: spell.snow });
    }
  }
}

function enemyPhase(battle: Battle, events: BattleEvent[]): void {
  for (const enemy of [0, 1].flatMap((row) => rowEnemies(battle, row))) {
    if (enemy.snow) {
      enemy.snow--;
      continue;
    }
    if (--enemy.clock > 0) continue;
    enemy.clock = ENEMIES[enemy.kind].maxClock;
    const intent = enemyIntent(enemy);
    enemy.actions++;
    const allies = rowEnemies(battle, enemy.row).filter(({ id }) => id !== enemy.id);
    if (intent.rally && allies.length) {
      for (const ally of allies) {
        const amount = Math.min(2, 6 - ally.armor);
        ally.armor += amount;
        events.push({ kind: 'status', id: ally.id, name: 'Armor', amount });
      }
      continue;
    }
    for (const hit of intent.hits) {
      const absorbed = Math.min(hit, battle.guard);
      const damage = hit - absorbed;
      battle.guard -= absorbed;
      battle.hp = Math.max(0, battle.hp - damage);
      events.push({ kind: 'attack', id: enemy.id, damage, absorbed });
      if (!battle.hp) return;
    }
  }
}

function spendBeat(battle: Battle, events: BattleEvent[], redraw: boolean): void {
  battle.beats++;
  battle.earlyUsed = false;
  if (!redraw) battle.bell = Math.min(REDRAW_MAX, battle.bell + 1);
  if (finish(battle, events)) return;
  enemyPhase(battle, events);
  if (!battle.hp) {
    finish(battle, events);
    return;
  }
  if (battle.pending.length) {
    fillBoard(battle, events);
  } else if (battle.waveClock !== null && --battle.waveClock === 0) {
    deployWave(battle, events);
  }
}

export function reduce(battle: Battle, command: Command): Transition | null {
  if (battle.result) return null;
  const events: BattleEvent[] = [];
  if (command.kind === 'cast') {
    const card = battle.hand.find(({ id }) => id === command.card);
    if (!card || !legalTargets(battle, card).some((target) => sameTarget(target, command.target))) return null;
    const state = structuredClone(battle);
    cast(state, card, command.target, events);
    spendBeat(state, events, false);
    return { state, events };
  }
  if (command.kind === 'wave') {
    if (!canCallWave(battle)) return null;
    const state = structuredClone(battle);
    state.earlyUsed = true;
    events.push({ kind: 'bell', name: 'wave' });
    deployWave(state, events);
    return { state, events };
  }
  const state = structuredClone(battle);
  state.discard.push(...state.hand);
  state.hand = [];
  fillHand(state);
  const charged = state.bell === REDRAW_MAX;
  state.bell = 0;
  events.push({ kind: 'bell', name: 'redraw' });
  if (!charged) spendBeat(state, events, true);
  return { state, events };
}
