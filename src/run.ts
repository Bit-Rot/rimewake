import { ENCOUNTERS, REWARDS, ROUTE, SPELLS, STARTER, CHARMS, type CharmId, type SpellId } from './content.ts';
import { WARD_MAX, charmFits, type Card } from './rules.ts';

const RUN_KEY = 'rimewake-run-v1';

export interface Run {
  version: 1;
  seed: number;
  hp: number;
  deck: Card[];
  node: number;
  phase: 'route' | 'battle' | 'reward';
}

export function newRun(seed = crypto.getRandomValues(new Uint32Array(1))[0]): Run {
  return {
    version: 1, seed, hp: WARD_MAX,
    deck: STARTER.map((spell, index) => ({ id: index + 1, spell })),
    node: 0, phase: 'route',
  };
}

export function activeEncounter(run: Run): number | null {
  const node = ROUTE[run.node];
  return node.kind === 'battle' ? node.encounter : null;
}

export function battleWon(run: Run, hp: number): Run | null {
  return activeEncounter(run) === ENCOUNTERS.length - 1 ? null : { ...run, hp, phase: 'reward' };
}

export function offers(run: Run): SpellId[] {
  return REWARDS[(activeEncounter(run) ?? 0) % REWARDS.length];
}

export function pickReward(run: Run, spell: SpellId): Run | null {
  if (run.phase !== 'reward' || !offers(run).includes(spell)) return null;
  const id = Math.max(...run.deck.map((card) => card.id)) + 1;
  return { ...run, node: run.node + 1, phase: 'route', deck: [...run.deck, { id, spell }] };
}

export function attachCharm(run: Run, charm: CharmId, id: number): Run | null {
  if (run.phase !== 'route' || ROUTE[run.node].kind !== 'shrine') return null;
  const card = run.deck.find((candidate) => candidate.id === id);
  if (!card || !charmFits(card, charm)) return null;
  return {
    ...run, node: run.node + 1,
    deck: run.deck.map((candidate) => candidate.id === id ? { ...candidate, charm } : candidate),
  };
}

export function saveRun(run: Run | null): void {
  try {
    if (run) localStorage.setItem(RUN_KEY, JSON.stringify(run));
    else localStorage.removeItem(RUN_KEY);
  } catch {
    // Blocked storage does not stop the active run.
  }
}

export function loadRun(): Run | null {
  try {
    const run: Run | null = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null');
    if (!run || run.version !== 1 || !Number.isInteger(run.node) || !ROUTE[run.node]
      || !Number.isInteger(run.seed) || run.seed < 0 || run.seed > 0xffffffff
      || !Number.isInteger(run.hp) || run.hp < 1 || run.hp > WARD_MAX
      || !['route', 'battle', 'reward'].includes(run.phase)
      || (ROUTE[run.node].kind === 'shrine' && run.phase !== 'route')
      || (run.node === ROUTE.length - 1 && run.phase === 'reward')
      || !Array.isArray(run.deck) || run.deck.length < STARTER.length || run.deck.length > STARTER.length + 4
      || !run.deck.every((card) => card && Number.isInteger(card.id) && card.id > 0
        && Object.hasOwn(SPELLS, card.spell)
        && (!card.charm || (Object.hasOwn(CHARMS, card.charm) && charmFits({ ...card, charm: undefined }, card.charm))))
      || new Set(run.deck.map(({ id }) => id)).size !== run.deck.length) return null;
    return run;
  } catch {
    return null;
  }
}
