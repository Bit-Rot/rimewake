export type TargetMode = 'enemy' | 'front' | 'row' | 'all' | 'ward';

export interface Spell {
  name: string;
  target: TargetMode;
  damage?: number;
  hits?: number;
  snow?: number;
  guard?: number;
  heal?: number;
  snowyBonus?: number;
  once?: boolean;
}

export const SPELLS = {
  splinter: { name: 'Ice Splinter', target: 'enemy', damage: 4 },
  hoarfrost: { name: 'Hoarfrost', target: 'enemy', snow: 2 },
  wardlight: { name: 'Wardlight', target: 'ward', guard: 6 },
  sleetline: { name: 'Sleetline', target: 'row', damage: 2 },
  lance: { name: 'Crack Lance', target: 'front', damage: 7 },
  hook: { name: 'Rimehook', target: 'enemy', damage: 2, snow: 1 },
  whiteout: { name: 'Whiteout', target: 'all', snow: 1 },
  mend: { name: 'Thaw Mend', target: 'ward', heal: 3, once: true },
  auger: { name: 'Ice Auger', target: 'enemy', damage: 5, snowyBonus: 3 },
  avalanche: { name: 'Avalanche', target: 'all', damage: 3 },
  snap: { name: 'Cold Snap', target: 'row', damage: 1, snow: 1 },
  hail: { name: 'Hail Burst', target: 'enemy', damage: 3, hits: 2 },
} satisfies Record<string, Spell>;

export type SpellId = keyof typeof SPELLS;
export const STARTER: SpellId[] = [
  'splinter', 'splinter', 'splinter', 'hoarfrost', 'hoarfrost',
  'wardlight', 'wardlight', 'sleetline', 'lance', 'hook',
];
export const REWARDS: SpellId[][] = [
  ['whiteout', 'mend', 'auger'],
  ['avalanche', 'snap', 'hail'],
];

export const CHARMS = {
  tooth: { name: 'Amber Tooth', effect: 'damage', amount: 2, text: '+2 damage per hit' },
  bead: { name: 'Hoar Bead', effect: 'snow', amount: 1, text: '+1 Snow' },
  seal: { name: 'Copper Seal', effect: 'guard', amount: 3, text: '+3 Guard' },
} as const;
export type CharmId = keyof typeof CHARMS;

interface EnemySpec {
  name: string;
  hp: number;
  attack: number;
  maxClock: number;
  armor?: number;
}
export const ENEMIES = {
  kite: { name: 'Glacier Kite', hp: 4, attack: 2, maxClock: 2 },
  hound: { name: 'Ridge Hound', hp: 7, attack: 3, maxClock: 3 },
  ram: { name: 'Glaze Ram', hp: 10, attack: 4, maxClock: 4, armor: 2 },
  needle: { name: 'Needle', hp: 6, attack: 2, maxClock: 2 },
  keeper: { name: 'Lantern Keeper', hp: 11, attack: 3, maxClock: 3 },
  whitehart: { name: 'Whitehart', hp: 28, attack: 5, maxClock: 3 },
} satisfies Record<string, EnemySpec>;

export type EnemyId = keyof typeof ENEMIES;
export interface Wave {
  delay: number;
  enemies: EnemyId[];
}
interface Encounter {
  name: string;
  waves: Wave[];
}
export const ENCOUNTERS: Encounter[] = [
  { name: 'Ridge Gate', waves: [
    { delay: 0, enemies: ['kite', 'hound'] },
    { delay: 4, enemies: ['hound', 'kite', 'kite'] },
  ] },
  { name: 'Blue Fen', waves: [
    { delay: 0, enemies: ['ram', 'kite', 'hound'] },
    { delay: 4, enemies: ['needle', 'hound'] },
    { delay: 4, enemies: ['ram', 'kite'] },
  ] },
  { name: 'Bell Quarry', waves: [
    { delay: 0, enemies: ['ram', 'needle', 'kite'] },
    { delay: 4, enemies: ['ram', 'hound'] },
    { delay: 4, enemies: ['keeper', 'needle'] },
  ] },
  { name: 'White Span', waves: [
    { delay: 0, enemies: ['keeper', 'needle'] },
    { delay: 3, enemies: ['ram', 'hound', 'kite'] },
    { delay: 4, enemies: ['keeper', 'hound'] },
  ] },
  { name: 'Crown of Ice', waves: [
    { delay: 0, enemies: ['keeper', 'hound'] },
    { delay: 4, enemies: ['needle', 'ram'] },
    { delay: 5, enemies: ['whitehart', 'kite'] },
  ] },
];

type RouteNode = { kind: 'battle'; encounter: number } | { kind: 'shrine' };
export const ROUTE: RouteNode[] = [
  { kind: 'battle', encounter: 0 },
  { kind: 'battle', encounter: 1 },
  { kind: 'shrine' },
  { kind: 'battle', encounter: 2 },
  { kind: 'battle', encounter: 3 },
  { kind: 'shrine' },
  { kind: 'battle', encounter: 4 },
];
