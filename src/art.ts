import type { EnemyId, SpellId } from './content.ts';

export const artUrl = (file: string): string => import.meta.env.BASE_URL + 'art/' + file + '.webp';
export const enemyArt = (kind: EnemyId): string => artUrl('enemy-' + kind);
export const spellArt = (spell: SpellId): string => artUrl('spell-' + spell);
export const arenaArt = (index: number): string => artUrl('arena-' + index);
