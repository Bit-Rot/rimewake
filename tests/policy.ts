import { ENCOUNTERS, ENEMIES } from '../src/content.ts';
import { canCallWave, enemyIntent, legalTargets, reduce, rowEnemies, type Battle, type Command } from '../src/rules.ts';
import { activeEncounter, attachCharm, battleWon, newRun, pickReward } from '../src/run.ts';
import { startBattle } from '../src/rules.ts';

function options(state: Battle): Command[] {
  const casts: Command[] = state.hand.flatMap((card) =>
    legalTargets(state, card).map((target) => ({ kind: 'cast', card: card.id, target })));
  if (canCallWave(state) && state.enemies.length <= 1) casts.push({ kind: 'wave' });
  casts.push({ kind: 'redraw' });
  return casts;
}

function score(state: Battle): number {
  if (state.result === 'defeat') return -1e6;
  if (state.result === 'victory') return 1e4 + 30 * state.hp - state.beats;
  const reinforcements = ENCOUNTERS[state.encounter].waves.slice(state.nextWave).flatMap(({ enemies }) => enemies);
  const reserve = [...reinforcements, ...state.pending.map(({ kind }) => kind)];
  const liveCost = state.enemies.reduce((sum, enemy) => sum + enemy.hp + enemy.armor + 3.5, 0);
  const reserveCost = reserve.reduce((sum, kind) => sum + ENEMIES[kind].hp
    + ('armor' in ENEMIES[kind] ? 2 : 0) + 3.5, 0);
  const threats = state.enemies.reduce((sum, enemy) => {
    const intent = enemyIntent(enemy);
    const hits = intent.hits.reduce((total, damage) => total + damage, 0);
    const cost = intent.rally && rowEnemies(state, enemy.row).length > 1 ? 1.4 : hits;
    return sum + cost / (enemy.clock + enemy.snow);
  }, 0);
  return state.hp * 8 + state.guard * 2.0 - (liveCost + reserveCost) * 1.6
    - Math.max(0, threats - state.guard * 0.3) * 1.2
    + state.bell * 0.35 + state.hand.length * 0.24 - state.beats * 0.68;
}

interface Candidate {
  state: Battle;
  command: Command | null;
  score: number;
}

function choose(state: Battle): Command {
  let beam: Candidate[] = [{ state, command: null, score: score(state) }];
  for (let depth = 0; depth < 5; depth++) {
    const seen = new Set<string>();
    const next: Candidate[] = [];
    for (const prospect of beam) {
      if (prospect.state.result) { next.push(prospect); continue; }
      for (const command of options(prospect.state)) {
        const outcome = reduce(prospect.state, command)!;
        const signature = JSON.stringify(outcome.state);
        if (seen.has(signature)) continue;
        seen.add(signature);
        next.push({ state: outcome.state, command: prospect.command ?? command, score: score(outcome.state) });
      }
    }
    beam = next.sort((a, b) => b.score - a.score).slice(0, 27);
  }
  return beam[0].command!;
}

export function winningExpedition(seed: number) {
  let run = newRun(seed);
  const battles: { encounter: number; commands: Command[]; beats: number; hp: number }[] = [];
  const rewards = ['mend', 'hail', 'auger', 'avalanche'] as const;
  const charms: { node: number; charm: 'tooth' | 'seal'; card: number }[] = [];
  while (true) {
    const encounter = activeEncounter(run);
    if (encounter === null) {
      const choice = run.node === 2
        ? { node: 2, charm: 'tooth', card: 12 } as const
        : { node: 5, charm: 'seal', card: 6 } as const;
      charms.push(choice);
      run = attachCharm(run, choice.charm, choice.card)!;
      continue;
    }
    let state = startBattle(encounter, run.hp, run.deck, run.seed);
    const commands: Command[] = [];
    while (!state.result && commands.length < 190) {
      const command = choose(state);
      commands.push(command);
      state = reduce(state, command)!.state;
    }
    if (!state.result || state.result === 'defeat') {
      throw new Error('Policy failed at encounter ' + encounter + ' with seed ' + seed
        + ', HP ' + state.hp + ', commands ' + commands.length);
    }
    battles.push({ encounter, commands, beats: state.beats, hp: state.hp });
    const cleared = battleWon(run, state.hp);
    if (!cleared) return { battles, rewards, charms };
    run = pickReward(cleared, rewards[encounter])!;
  }
}

if (process.argv[1]?.endsWith('/tests/policy.ts')) {
  const result = winningExpedition(Number(process.argv[2] ?? 17));
  console.log(result.battles.map(({ encounter, beats, hp }) => ({ encounter, beats, hp })));
}
