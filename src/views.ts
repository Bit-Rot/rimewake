import { arenaArt, artUrl, enemyArt, spellArt } from './art.ts';
import {
  CHARMS, ENCOUNTERS, ENEMIES, ROUTE, type CharmId, type SpellId,
} from './content.ts';
import {
  canCallWave, cardSpec, charmFits, enemyIntent, REDRAW_MAX, rowEnemies, WARD_MAX,
  type Battle, type Card, type Enemy,
} from './rules.ts';
import { activeEncounter, offers, type Run } from './run.ts';

const prop = (id: string): string => artUrl('prop-' + id);

export function image(url: string, className: string, actor?: string): string {
  return '<img class="' + className + '" src="' + url + '" alt="" draggable="false"'
    + (actor ? ' data-actor="' + actor + '"' : '') + '>';
}

export function chrome(hp?: number): string {
  return '<header class="corner corner-left">'
    + '<button class="icon-button" data-action="title" aria-label="Title screen" title="Title screen">‹</button>'
    + (hp === undefined ? '' : '<span class="mini-ward">' + image(prop('ward'), '') + hp + ' / ' + WARD_MAX + '</span>')
    + '</header>';
}

export function settingsControl(): string {
  return '<button class="icon-button settings-button" data-action="settings" aria-label="Settings" title="Settings">⚙</button>';
}

export function titleView(resumable: boolean): string {
  return '<main class="title-screen screen">'
    + '<div class="title-content"><div class="crest" aria-hidden="true">' + image(prop('ward'), '') + '</div>'
    + '<h1>Rimewake</h1><div class="title-rule" aria-hidden="true"></div>'
    + '<nav class="menu-actions">'
    + (resumable ? '<button class="game-button primary" data-action="continue">Continue</button>' : '')
    + '<button class="game-button ' + (resumable ? 'secondary' : 'primary') + '" data-action="new">New Expedition</button>'
    + '</nav></div></main>';
}

export function routeView(run: Run): string {
  const node = ROUTE[run.node];
  const name = node.kind === 'battle' ? ENCOUNTERS[node.encounter].name : 'Charm Shrine';
  return '<main class="route-screen screen">' + chrome(run.hp)
    + '<h1>The Frostroad</h1>'
    + '<div class="trail-nodes">' + ROUTE.map((stop, index) => {
      const label = stop.kind === 'battle' ? ENCOUNTERS[stop.encounter].name : 'Charm Shrine';
      const art = stop.kind === 'battle' ? arenaArt(stop.encounter) : arenaArt(5);
      const selected = index === run.node;
      return '<button class="route-node ' + (selected ? 'current' : index < run.node ? 'complete' : 'locked') + '"'
        + (selected ? ' data-action="enter" aria-current="step"' : ' disabled')
        + ' style="--node-shift:' + [16, 2, -13, 4, -16, -4, -28][index] + 'px">'
        + image(art, 'route-paint') + '<span>' + label + '</span></button>';
    }).join('') + '</div>'
    + '<button class="game-button primary travel" data-action="enter">Travel to ' + name + '</button>'
    + '</main>';
}

function cardText(card: Card): string {
  const spec = cardSpec(card);
  const rules: string[] = [];
  if (spec.damage) rules.push(spec.damage + (spec.hits ? ' damage × ' + spec.hits : ' damage'));
  if (spec.snowyBonus) rules.push('+' + spec.snowyBonus + ' vs. Snowed');
  if (spec.snow) rules.push(spec.snow + ' Snow');
  if (spec.guard) rules.push('+' + spec.guard + ' Guard');
  if (spec.heal) rules.push('Restore ' + spec.heal + ' health');
  if (spec.once) rules.push('Once per battle');
  return rules.join(' · ');
}

export function cardView(card: Card, attrs = '', disabled = false): string {
  const spec = cardSpec(card);
  const label = { enemy: 'Enemy', front: 'Front enemy', row: 'Enemy row', all: 'All enemies', ward: 'Ward' }[spec.target];
  const body = '<span class="card-plate">'
    + image(spellArt(card.spell), 'spell-paint')
    + '<span class="card-target">' + label + '</span>'
    + (card.charm ? '<span class="card-charm" title="' + CHARMS[card.charm].name + '">'
      + image(prop(card.charm), '') + '</span>' : '')
    + '<span class="card-type"><strong>' + spec.name + '</strong><span>' + cardText(card) + '</span></span></span>';
  return attrs
    ? '<button class="spell-card ' + (spec.target === 'ward' ? 'warm' : '') + '" ' + attrs
      + (disabled ? ' disabled' : '') + ' aria-label="' + spec.name + ', ' + label + ', ' + cardText(card) + '">' + body + '</button>'
    : '<div class="spell-card ' + (spec.target === 'ward' ? 'warm' : '') + '">' + body + '</div>';
}

function enemyView(enemy: Enemy, front: boolean, rally: boolean): string {
  const name = ENEMIES[enemy.kind].name;
  const intent = enemyIntent(enemy);
  const attack = rally ? '+2' : intent.hits.length > 1 ? intent.hits[0] + '×' + intent.hits.length : String(intent.hits[0]);
  return '<button class="enemy enemy-' + enemy.kind + (front ? ' front' : '') + (enemy.snow ? ' snowed' : '')
    + (enemy.clock === 1 && !enemy.snow ? ' imminent' : '') + '" data-enemy="' + enemy.id + '" data-aim="enemy:' + enemy.id + '"'
    + ' data-hp="' + enemy.hp + '" data-clock="' + enemy.clock + '" data-snow="' + enemy.snow + '"'
    + ' aria-label="' + name + ', ' + enemy.hp + ' health, ' + enemy.clock + ' countdown, '
    + (rally ? 'grants armor' : attack + ' attack') + (enemy.snow ? ', ' + enemy.snow + ' Snow' : '')
    + (enemy.armor ? ', ' + enemy.armor + ' armor' : '') + '">'
    + '<span class="enemy-shadow"></span>' + image(enemyArt(enemy.kind), 'enemy-art', 'enemy-' + enemy.id)
    + '<span class="enemy-title">' + name + '</span>'
    + '<span class="enemy-stats">'
    + '<span class="stat life" title="Health"><i aria-hidden="true">♥</i>' + enemy.hp + '</span>'
    + '<span class="stat power" title="' + (rally ? 'Armor to row allies' : 'Attack') + '"><i aria-hidden="true">' + (rally ? '⬡' : '◆') + '</i>' + attack + '</span>'
    + '<span class="stat clock" title="Countdown"><i aria-hidden="true">◷</i>' + enemy.clock + '</span>'
    + '</span>'
    + ((enemy.snow || enemy.armor) ? '<span class="status-rail">'
      + (enemy.snow ? '<span class="status snow" title="Snow">❄ ' + enemy.snow + '</span>' : '')
      + (enemy.armor ? '<span class="status armor" title="Armor">⬡ ' + enemy.armor + '</span>' : '') + '</span>' : '')
    + '</button>';
}

function wardView(battle: Battle): string {
  return '<button class="ward" data-aim="ward" aria-label="Ward, ' + battle.hp + ' of ' + WARD_MAX + ' health, '
    + battle.guard + ' Guard">'
    + '<span class="ward-glow"></span>' + image(prop('ward'), 'ward-art', 'ward')
    + '<span class="ward-name">The Ward</span>'
    + '<span class="ward-health" style="--ward-health:' + battle.hp / WARD_MAX * 100 + '%"><strong data-ward-hp="' + battle.hp + '">♥ &nbsp;'
    + battle.hp + '</strong><small> / ' + WARD_MAX + '</small></span>'
    + '<span class="ward-guard" title="Guard">⬡ &nbsp;' + battle.guard + '</span></button>';
}

function waveView(battle: Battle): string {
  const total = ENCOUNTERS[battle.encounter].waves.length;
  const queued = battle.pending.length;
  const value = queued ? '+' + queued : battle.waveClock ?? '✓';
  return '<button class="bell wave-bell" data-action="wave" data-wave-clock="' + (battle.waveClock ?? '') + '"'
    + (!canCallWave(battle) ? ' disabled' : '')
    + ' aria-label="Call wave early, ' + (queued ? queued + ' queued' : battle.waveClock ?? 'last wave') + '">'
    + image(prop('wave'), 'bell-art')
    + '<span class="bell-clock">' + value + '</span><span class="bell-name">Wave '
    + battle.nextWave + ' / ' + total + '</span></button>';
}

function redrawView(battle: Battle): string {
  return '<button class="bell redraw-bell ' + (battle.bell === REDRAW_MAX ? ' charged' : '') + '" data-action="redraw"'
    + ' aria-label="Redraw, ' + (battle.bell === REDRAW_MAX ? 'free' : 'costs one beat') + '" title="Redraw [R]">'
    + image(prop('redraw'), 'bell-art')
    + '<span class="bell-clock" data-bell-charge="' + battle.bell + '">' + (REDRAW_MAX - battle.bell || '✦')
    + '</span><span class="bell-name">Redraw</span></button>';
}

export function battleView(battle: Battle): string {
  const rows = [0, 1].map((row) => {
    const enemies = rowEnemies(battle, row);
    return '<div class="enemy-row" data-row="' + row + '">'
      + [0, 1, 2].map((col) => '<div class="enemy-slot" data-slot="' + col + '">'
        + (enemies[col] ? enemyView(enemies[col], col === 0, enemies[col].kind === 'keeper' && enemies.length > 1) : '<span class="empty-mark"></span>')
        + '</div>').join('')
      + '<button class="row-target" data-aim="row:' + row + '" aria-label="' + (row === 0 ? 'Upper' : 'Lower') + ' row" tabindex="-1">❯</button></div>';
  }).join('');
  return '<main class="battle-screen screen" data-beat="' + battle.beats + '">'
    + chrome() + '<header class="battle-heading"><span class="fight-progress">Battle ' + (battle.encounter + 1) + ' / '
    + ENCOUNTERS.length + '</span><h1>' + ENCOUNTERS[battle.encounter].name + '</h1></header>'
    + '<section class="arena" aria-label="Battlefield">' + wardView(battle)
    + '<div class="enemy-grid" aria-label="Enemy grid">' + rows
    + '<button class="game-button cast-all" data-aim="all" tabindex="-1">Cast on all</button></div>'
    + waveView(battle) + '</section>'
    + '<section class="spell-dock" aria-label="Hand">'
    + '<div class="piles"><button class="pile draw" data-action="deck" title="Inspect deck" aria-label="Inspect deck, '
    + battle.draw.length + ' cards in draw pile"><span class="pile-back">❖</span><strong>' + battle.draw.length + '</strong>'
    + '<small>Draw</small></button><span class="pile discard" title="Discard pile"><span class="pile-back">❖</span>'
    + '<strong>' + battle.discard.length + '</strong><small>Discard</small></span></div>'
    + '<div class="spell-hand">' + battle.hand.map((card, index) => cardView(card, 'data-card="' + card.id
      + '" aria-pressed="false" style="--hand-index:' + index + ';--hand-bias:' + (index - (battle.hand.length - 1) / 2) + '"')).join('')
    + '</div>' + redrawView(battle) + '</section>'
    + '<div class="aim-ray" aria-hidden="true"></div></main>';
}

export function rewardView(run: Run): string {
  const name = ENCOUNTERS[activeEncounter(run)!].name;
  return '<main class="reward-screen scene-panel screen">' + chrome(run.hp)
    + '<header class="scene-heading"><span>' + name + '</span><h1>Choose a Spell</h1></header>'
    + '<div class="reward-spells">' + offers(run).map((spell: SpellId) => cardView({ id: 0, spell }, 'data-reward="' + spell + '"')).join('')
    + '</div></main>';
}

export function shrineView(run: Run, charm: CharmId | null, card: number | null): string {
  return '<main class="shrine-screen scene-panel screen">' + chrome(run.hp)
    + '<header class="scene-heading"><h1>Charm Shrine</h1></header>'
    + '<div class="charm-choices">' + (Object.keys(CHARMS) as CharmId[]).map((id) => {
      return '<button class="charm-choice ' + (charm === id ? 'chosen' : '') + '" data-charm="' + id
        + '" aria-pressed="' + (charm === id) + '">' + image(prop(id), '') + '<strong>' + CHARMS[id].name
        + '</strong><span>' + CHARMS[id].text + '</span></button>';
    }).join('') + '</div>'
    + (charm ? '<div class="shrine-spells">' + run.deck.filter((candidate) => charmFits(candidate, charm)).map((candidate) => {
      return cardView({ ...candidate, charm }, 'data-charm-card="' + candidate.id + '" aria-pressed="'
        + (card === candidate.id) + '"');
    }).join('') + '</div><button class="game-button primary" data-action="attach" ' + (card === null ? 'disabled' : '')
    + '>Attach Charm</button>' : '') + '</main>';
}

export function resultView(won: boolean, hp: number): string {
  return '<main class="result-screen ' + (won ? 'won' : 'lost') + ' scene-panel screen"><div class="result-content">'
    + image(prop('ward'), 'result-ward') + '<h1>' + (won ? 'Expedition Won' : 'Ward Shattered') + '</h1>'
    + (won ? '<span class="result-hp">♥ &nbsp;' + hp + ' / ' + WARD_MAX + '</span>' : '')
    + '<div class="menu-actions"><button class="game-button primary" data-action="new">New Expedition</button>'
    + '<button class="game-button secondary" data-action="title">Title Screen</button></div></div></main>';
}

export function modalView(kind: 'settings' | 'deck' | 'replace', muted: boolean, reduced: boolean, run: Run | null): string {
  const title = kind === 'settings' ? 'Settings' : kind === 'deck' ? 'Spellbook' : 'Abandon Expedition?';
  let contents = '';
  if (kind === 'settings') {
    contents = '<button class="setting-toggle" data-action="mute" aria-pressed="' + muted + '">Mute <span>'
      + (muted ? 'On' : 'Off') + '</span></button><button class="setting-toggle" data-action="motion" aria-pressed="'
      + reduced + '">Reduced Motion <span>' + (reduced ? 'On' : 'Off') + '</span></button>';
  } else if (kind === 'deck') {
    contents = '<div class="spellbook-cards">' + (run?.deck ?? []).map((card) => cardView(card)).join('') + '</div>';
  } else {
    contents = '<button class="game-button primary" data-action="replace">New Expedition</button>';
  }
  return '<div class="modal-shade"><section class="modal modal-' + kind + '" role="dialog" aria-modal="true" aria-label="'
    + title + '"><header><h2>' + title + '</h2><button class="icon-button" data-action="close" aria-label="Close">×</button>'
    + '</header>' + contents + '</section></div>';
}
