import type { EnemyId, SpellId } from './content.ts';

export function artUrl(file: string): string {
  return new URL(import.meta.env.BASE_URL + 'art/' + file + '.webp', document.baseURI).href;
}
export const enemyArt = (kind: EnemyId): string => artUrl('enemy-' + kind);
export const spellArt = (spell: SpellId): string => artUrl('spell-' + spell);
export const arenaArt = (index: number): string => artUrl('arena-' + index);
