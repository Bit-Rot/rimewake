import '@fontsource/cinzel/latin-700.css';
import '@fontsource/cinzel/latin-900.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import './style.css';

import { arenaArt, artUrl, spellArt } from './art.ts';
import { GameAudio } from './audio.ts';
import { CHARMS, type CharmId, type SpellId } from './content.ts';
import {
  legalTargets, reduce, sameTarget, startBattle, targetEnemies,
  type Battle, type BattleEvent, type Command, type Target,
} from './rules.ts';
import {
  activeEncounter, attachCharm, battleWon, loadRun, newRun, pickReward, saveRun, type Run,
} from './run.ts';
import { Stage } from './stage.ts';
import {
  battleView, modalView, resultView, rewardView, routeView, settingsControl, shrineView, titleView,
} from './views.ts';

type Screen = 'title' | 'route' | 'battle' | 'reward' | 'shrine' | 'result';
type Modal = 'settings' | 'deck' | 'replace';
interface Drag {
  card: number;
  x: number;
  y: number;
  active: boolean;
}

const root = document.querySelector<HTMLElement>('#game')!;
const stage = new Stage(document.querySelector<HTMLCanvasElement>('#stage')!);
const audio = new GameAudio();
const titleArt = artUrl('title');
const motionSetting = matchMedia('(prefers-reduced-motion: reduce)');
let muted = preference('muted') === 'true';
let reduced = preference('reduced') === null ? motionSetting.matches : preference('reduced') === 'true';
let run: Run | null = loadRun();
let battle: Battle | null = null;
let screen: Screen = 'title';
let modal: Modal | null = null;
let selected: number | null = null;
let keyboardTarget = -1;
let drag: Drag | null = null;
let ignoreClickUntil = 0;
let busy = false;
let charm: CharmId | null = null;
let charmCard: number | null = null;
let won = false;
let outcomeHp = 0;

function preference(key: string, value?: boolean): string | null {
  try {
    if (value !== undefined) localStorage.setItem('rimewake-' + key, String(value));
    return localStorage.getItem('rimewake-' + key);
  } catch {
    return null;
  }
}

function applySettings(): void {
  document.documentElement.classList.toggle('reduced', reduced);
  stage.setReduced(reduced);
  audio.setMuted(muted);
}

function render(focus?: string): void {
  let view = '';
  let backdrop = titleArt;
  let arena: number | undefined;
  switch (screen) {
    case 'title': view = titleView(Boolean(run)); break;
    case 'route': view = routeView(run!); break;
    case 'battle': view = battleView(battle!); arena = battle!.encounter; break;
    case 'reward': view = rewardView(run!); arena = activeEncounter(run!)!; break;
    case 'shrine': view = shrineView(run!, charm, charmCard); arena = 5; break;
    case 'result': view = resultView(won, outcomeHp); arena = won ? 4 : battle!.encounter; break;
  }
  root.dataset.screen = screen;
  root.innerHTML = view + settingsControl() + (modal ? modalView(modal, muted, reduced, run) : '');
  if (modal) {
    root.querySelector('main')!.inert = true;
    root.querySelector<HTMLButtonElement>('.settings-button')!.inert = true;
  }
  if (arena !== undefined) backdrop = arenaArt(arena);
  stage.setBackdrop(backdrop, arena === undefined ? undefined : artUrl('ground-' + arena));
  stage.sync(root);
  if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}

function menu(next: Screen, focus?: string): void {
  screen = next;
  modal = null;
  selected = null;
  keyboardTarget = -1;
  drag = null;
  charm = null;
  charmCard = null;
  render(focus);
}

function begin(): void {
  run = newRun();
  saveRun(run);
  menu('route', '.travel');
}

function enter(): void {
  if (!run) return;
  const encounter = activeEncounter(run);
  if (encounter === null) {
    menu('shrine', '[data-charm]');
  } else {
    run = { ...run, phase: 'battle' };
    saveRun(run);
    battle = startBattle(encounter, run.hp, run.deck, run.seed);
    menu('battle');
    audio.play('wave');
  }
}

function resume(): void {
  if (!run) return;
  if (run.phase === 'battle') enter();
  else if (run.phase === 'reward') menu('reward', '[data-reward]');
  else menu('route', '.travel');
}

function currentTargets(): Target[] {
  if (!battle || selected === null) return [];
  const card = battle.hand.find(({ id }) => id === selected);
  return card ? legalTargets(battle, card) : [];
}

function parseAim(value?: string): Target | null {
  if (value === 'all' || value === 'ward') return value;
  if (value?.startsWith('enemy:')) return { enemy: Number(value.slice(6)) };
  if (value?.startsWith('row:')) return { row: Number(value.slice(4)) };
  return null;
}

function aimFromElement(element: Element | null): Target | null {
  const aim = element?.closest<HTMLElement>('[data-aim]');
  const raw = parseAim(aim?.dataset.aim);
  if (!battle || raw === null) return null;
  const legal = currentTargets();
  if (legal.some((target) => sameTarget(target, raw))) return raw;
  if (typeof raw !== 'string' && 'enemy' in raw) {
    if (legal.includes('all')) return 'all';
    const row = battle.enemies.find(({ id }) => id === raw.enemy)?.row;
    if (row !== undefined && legal.some((target) => sameTarget(target, { row }))) return { row };
  }
  return null;
}

function aimSelector(target: Target): string {
  const value = typeof target === 'string' ? target : 'enemy' in target ? 'enemy:' + target.enemy : 'row:' + target.row;
  return '[data-aim="' + value + '"]';
}

function select(id: number | null): void {
  if (selected === id) id = null;
  selected = id;
  keyboardTarget = -1;
  const targets = currentTargets();
  const board = root.querySelector('.battle-screen');
  board?.classList.toggle('aiming', id !== null);
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-card]')) {
    const active = Number(button.dataset.card) === id;
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', String(active));
  }
  for (const button of root.querySelectorAll<HTMLElement>('[data-aim]')) {
    const aim = aimFromElement(button);
    button.classList.toggle('legal', aim !== null);
  }
  for (const row of root.querySelectorAll<HTMLElement>('[data-row]')) {
    row.classList.toggle('row-aim', targets.some((target) => typeof target !== 'string'
      && 'row' in target && target.row === Number(row.dataset.row)));
  }
  preview(null);
}

function preview(target: Target | null, x?: number, y?: number): void {
  const ids = battle && target ? targetEnemies(battle, target).map(({ id }) => id) : [];
  for (const button of root.querySelectorAll<HTMLElement>('[data-aim]')) {
    const aim = parseAim(button.dataset.aim);
    button.classList.toggle('aim-focus', aim !== null && target !== null && (sameTarget(aim, target)
      || (typeof aim !== 'string' && 'enemy' in aim && ids.includes(aim.enemy))));
  }
  const ray = root.querySelector<HTMLElement>('.aim-ray');
  const card = root.querySelector<HTMLElement>('[data-card].selected');
  if (!ray || !card) {
    ray?.classList.remove('live');
    return;
  }
  let tx = x;
  let ty = y;
  if (target !== null) {
    const rect = root.querySelector(aimSelector(target))?.getBoundingClientRect();
    if (rect) {
      tx = rect.x + rect.width / 2;
      ty = rect.y + rect.height / 2;
    }
  }
  if (tx === undefined || ty === undefined) {
    ray.classList.remove('live');
    return;
  }
  const rect = card.getBoundingClientRect();
  const sx = rect.x + rect.width / 2;
  const sy = rect.y + 15;
  ray.style.setProperty('--ray-x', sx + 'px');
  ray.style.setProperty('--ray-y', sy + 'px');
  ray.style.setProperty('--ray-length', Math.hypot(tx - sx, ty - sy) + 'px');
  ray.style.setProperty('--ray-angle', Math.atan2(ty - sy, tx - sx) + 'rad');
  ray.classList.toggle('snapped', target !== null);
  ray.classList.add('live');
}

function feedback(selector: string, text: string, tone: string): void {
  const host = root.querySelector<HTMLElement>(selector);
  if (!host) return;
  const rect = host.getBoundingClientRect();
  const mark = document.createElement('span');
  mark.className = 'combat-float ' + tone;
  mark.textContent = text;
  mark.style.left = rect.left + rect.width * (0.45 + 0.10 * Math.random()) + 'px';
  mark.style.top = rect.top + rect.height * 0.46 + 'px';
  document.body.append(mark);
  setTimeout(() => mark.remove(), 760);
}

function castFlight(event: Extract<BattleEvent, { kind: 'cast' }>): void {
  const from = root.querySelector('[data-card="' + event.card + '"]')?.getBoundingClientRect();
  const to = root.querySelector(event.ward ? '.ward' : '[data-enemy="' + event.targets[0] + '"]')?.getBoundingClientRect();
  if (!from || !to || reduced) return;
  const mote = document.createElement('span');
  mote.className = 'cast-mote';
  mote.style.left = from.left + from.width / 2 + 'px';
  mote.style.top = from.top + from.height * 0.4 + 'px';
  mote.style.backgroundImage = 'url("' + spellArt(event.spell) + '")';
  document.body.append(mote);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height * 0.46 - (from.top + from.height * 0.4);
  const animation = mote.animate([
    { opacity: 0, transform: 'translate(-50%, -50%) scale(.6)' },
    { opacity: 1, transform: 'translate(-50%, -50%) translate(' + dx * 0.56 + 'px,' + (dy * 0.56 - 28) + 'px) scale(1.1)' },
    { opacity: 0, transform: 'translate(-50%, -50%) translate(' + dx + 'px,' + dy + 'px) scale(.45)' },
  ], { duration: 230, easing: 'ease-out' });
  void animation.finished.then(() => mote.remove(), () => mote.remove());
}

function delay(ms: number): Promise<void> {
  return reduced ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}

async function animate(events: BattleEvent[]): Promise<void> {
  for (const event of events) {
    switch (event.kind) {
      case 'cast':
        audio.play('cast');
        castFlight(event);
        await delay(140);
        break;
      case 'damage':
        stage.pulse('enemy-' + event.id, 'hit');
        feedback('[data-enemy="' + event.id + '"]', event.amount ? '−' + event.amount : '⬡', 'hurt');
        audio.play('hit');
        await delay(70);
        break;
      case 'status':
        if (event.amount) {
          feedback('[data-enemy="' + event.id + '"]', '+' + event.amount + ' ' + event.name, 'ice');
          audio.play(event.name === 'Snow' ? 'snow' : 'ward');
        }
        break;
      case 'death':
        stage.pulse('enemy-' + event.id, 'death');
        break;
      case 'attack':
        stage.pulse('enemy-' + event.id, 'attack');
        await delay(90);
        stage.pulse('ward', 'hit');
        feedback('.ward', event.damage ? '−' + event.damage : '⬡', 'hurt');
        audio.play('hit');
        await delay(105);
        break;
      case 'ward':
        if (event.amount) {
          feedback('.ward', '+' + event.amount + ' ' + event.name, 'amber');
          audio.play('ward');
        }
        await delay(90);
        break;
      case 'bell':
        audio.play(event.name);
        root.querySelector('[data-action="' + event.name + '"]')?.classList.add('ringing');
        await delay(125);
        break;
      default:
        break;
    }
  }
}

async function issue(command: Command): Promise<void> {
  if (!battle || busy || modal || screen !== 'battle') return;
  const outcome = reduce(battle, command);
  if (!outcome) return;
  const keyboard = document.activeElement instanceof HTMLElement && document.activeElement.matches(':focus-visible');
  busy = true;
  root.classList.add('busy');
  select(null);
  try {
    await animate(outcome.events);
    battle = outcome.state;
    if (battle.result) {
      outcomeHp = battle.hp;
      won = battle.result === 'victory';
      audio.play(won ? 'win' : 'lose');
      await delay(220);
      run = won ? battleWon(run!, battle.hp) : null;
      saveRun(run);
      menu(run ? 'reward' : 'result', keyboard ? '[data-reward], [data-action="new"]' : undefined);
    } else {
      render(keyboard ? '[data-card], [data-action="redraw"]' : undefined);
      const arrivals = outcome.events.filter((event) => event.kind === 'spawn');
      if (arrivals.length && command.kind !== 'wave') audio.play('wave');
      for (const event of arrivals) stage.pulse('enemy-' + event.id, 'spawn');
    }
  } finally {
    busy = false;
    root.classList.remove('busy');
  }
}

function action(value: string): void {
  if (busy) return;
  switch (value) {
    case 'title': menu('title', run ? '[data-action="continue"]' : '[data-action="new"]'); break;
    case 'new':
      if (run) { modal = 'replace'; render('[data-action="close"]'); }
      else begin();
      break;
    case 'continue': resume(); break;
    case 'replace': begin(); break;
    case 'enter': enter(); break;
    case 'settings':
    case 'deck':
      modal = value;
      select(null);
      render('[data-action="close"]');
      break;
    case 'close': {
      const restore = modal === 'replace' ? 'new' : modal;
      modal = null;
      render('[data-action="' + restore + '"]');
      break;
    }
    case 'mute':
      muted = !muted;
      preference('muted', muted);
      applySettings();
      render('[data-action="mute"]');
      break;
    case 'motion':
      reduced = !reduced;
      preference('reduced', reduced);
      applySettings();
      render('[data-action="motion"]');
      break;
    case 'wave':
    case 'redraw':
      void issue({ kind: value });
      break;
    case 'attach': {
      if (!run || !charm || charmCard === null) break;
      const updated = attachCharm(run, charm, charmCard);
      if (!updated) break;
      audio.play('ward');
      run = updated;
      saveRun(run);
      menu('route', '.travel');
      break;
    }
    default: break;
  }
}

function commit(target: Target): void {
  if (selected !== null) void issue({ kind: 'cast', card: selected, target });
}

root.addEventListener('click', (event) => {
  if (busy || performance.now() < ignoreClickUntil) return;
  const button = (event.target as Element).closest<HTMLButtonElement>('button');
  if (!button || button.disabled) return;
  audio.unlock();
  const data = button.dataset;
  if (data.action) action(data.action);
  else if (data.card) select(Number(data.card));
  else if (data.aim && selected !== null) {
    const target = aimFromElement(button);
    if (target !== null) commit(target);
  } else if (data.reward && run) {
    const updated = pickReward(run, data.reward as SpellId);
    if (!updated) return;
    audio.play('ward');
    run = updated;
    saveRun(run);
    menu('route', '.travel');
  } else if (data.charm && Object.hasOwn(CHARMS, data.charm)) {
    charm = data.charm as CharmId;
    charmCard = null;
    render('[data-charm="' + charm + '"]');
  } else if (data.charmCard) {
    charmCard = Number(data.charmCard);
    render('[data-charm-card="' + charmCard + '"]');
  }
});

root.addEventListener('pointerdown', (event) => {
  if (screen !== 'battle' || busy || modal || event.button !== 0 || event.pointerType !== 'mouse') return;
  const card = (event.target as Element).closest<HTMLElement>('[data-card]');
  if (card) drag = { card: Number(card.dataset.card), x: event.clientX, y: event.clientY, active: false };
});

window.addEventListener('pointermove', (event) => {
  if (screen !== 'battle' || busy || modal || event.pointerType === 'touch') return;
  if (drag && !drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 10) {
    drag.active = true;
    if (selected !== drag.card) select(drag.card);
  }
  if (selected !== null) preview(aimFromElement(document.elementFromPoint(event.clientX, event.clientY)), event.clientX, event.clientY);
});

window.addEventListener('pointerup', (event) => {
  if (!drag) return;
  const active = drag.active;
  drag = null;
  if (!active) return;
  ignoreClickUntil = performance.now() + 190;
  const target = aimFromElement(document.elementFromPoint(event.clientX, event.clientY));
  if (target === null) select(null);
  else {
    audio.unlock();
    commit(target);
  }
});

window.addEventListener('pointercancel', () => {
  if (drag?.active) select(null);
  drag = null;
});

document.addEventListener('keydown', (event) => {
  if (busy || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape') {
    if (modal) action('close');
    else if (selected !== null) select(null);
    return;
  }
  if (modal) {
    if (event.key !== 'Tab') return;
    const stops = [...root.querySelectorAll<HTMLButtonElement>('.modal button:not(:disabled)')];
    if (event.shiftKey && document.activeElement === stops[0]) { event.preventDefault(); stops.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === stops.at(-1)) { event.preventDefault(); stops[0]?.focus(); }
    return;
  }
  if (screen !== 'battle' || !battle) return;
  const finger = Number(event.key) - 1;
  if (/^[1-5]$/.test(event.key) && battle.hand[finger]) {
    event.preventDefault();
    select(battle.hand[finger].id);
    return;
  }
  if (event.key.toLowerCase() === 'r') {
    event.preventDefault();
    audio.unlock();
    action('redraw');
    return;
  }
  const targets = currentTargets();
  if (!targets.length) return;
  if (['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
    keyboardTarget = keyboardTarget === -1
      ? (step > 0 ? 0 : targets.length - 1)
      : (keyboardTarget + step + targets.length) % targets.length;
    const target = targets[keyboardTarget];
    preview(target);
    root.querySelector<HTMLElement>(aimSelector(target))?.focus({ preventScroll: true });
  } else if (event.key === 'Enter' && (keyboardTarget >= 0 || document.activeElement === document.body)) {
    event.preventDefault();
    audio.unlock();
    commit(targets[Math.max(0, keyboardTarget)]);
  }
});

motionSetting.addEventListener('change', () => {
  if (preference('reduced') !== null) return;
  reduced = motionSetting.matches;
  applySettings();
});

applySettings();
render();
