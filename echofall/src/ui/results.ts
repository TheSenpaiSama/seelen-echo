// Ergebnisbildschirm: Platzierung, Statistiken, Erfahrung (hochzählend), Battle-Pass-Fortschritt, Freischaltungen.
import { h } from './dom';
import type { MatchResult } from '../match/match';
import { formatTime } from '../core/math';
import { cosmetic, type Cosmetic } from '../data/cosmetics';
import { RARITIES } from '../data/rarity';
import { cosmeticThumb } from './thumbs';
import { audio } from '../audio/audio';
import { SEASON, type QuestDef } from '../data/progression';
import { profile } from '../core/profile';

export interface Progression { levelsGained: number; tiersGained: number; unlocked: string[]; shards: number; quests: QuestDef[]; achievements: string[]; totalXp: number }

export function showResults(root: HTMLElement, r: MatchResult, prog: Progression, onContinue: () => void): HTMLElement {
  const win = r.victory;
  const stat = (v: string | number, l: string, delay: number) => h('div', { class: 'panel stat', style: `animation-delay:${delay}s` }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l));
  const xpList = h('div', { class: 'panel', style: 'padding:12px 16px' }, h('div', { class: 'h2', style: 'margin-top:0' }, 'Erfahrung'));
  r.xp.forEach((x, i) => xpList.append(h('div', { class: 'xp-line', style: `animation-delay:${0.6 + i * 0.12}s` }, h('span', null, x.label), h('b', null, `+${x.amount}`))));
  const totalEl = h('b', { style: 'font-family:var(--font-display);font-size:28px;color:var(--gold)' }, '0');
  xpList.append(h('div', { class: 'xp-line', style: 'border:0;animation-delay:1.4s' }, h('span', { style: 'font-weight:900' }, 'Gesamt'), totalEl));
  const p = profile.data;
  const passBar = h('i', { style: 'width:0%' });
  const passBox = h('div', { class: 'panel', style: 'padding:12px 16px' },
    h('div', { style: 'display:flex;justify-content:space-between;font-weight:900' }, h('span', null, `Battle Pass · Stufe ${p.pass.tier}`), h('span', { class: 'muted' }, `Level ${p.level}`)),
    h('div', { class: 'bar', style: 'height:12px;margin-top:8px' }, passBar),
    prog.tiersGained ? h('div', { class: 'chip', style: 'margin-top:8px;background:rgba(179,123,255,.25)' }, `+${prog.tiersGained} Stufe${prog.tiersGained > 1 ? 'n' : ''}`) : null,
    prog.levelsGained ? h('div', { class: 'chip', style: 'margin:8px 0 0 6px;background:rgba(255,207,77,.25)' }, `Level-Aufstieg! +${prog.levelsGained}`) : null,
    prog.shards ? h('div', { class: 'chip', style: 'margin:8px 0 0 6px;background:rgba(126,240,255,.2)' }, `◆ +${prog.shards} Splitter`) : null);
  const unlocks = h('div', { style: 'display:flex;flex-direction:column;gap:8px' });
  prog.unlocked.forEach((id, i) => {
    const c = cosmetic<Cosmetic>(id);
    unlocks.append(h('div', { class: `panel unlock`, style: `animation-delay:${1.6 + i * 0.2}s` }, h('div', { class: `thumb rcard rar-${c.rarity}`, style: `background-image:url(${cosmeticThumb(id)})` }), h('div', null, h('div', { class: `rname rar-${c.rarity}` }, `Neu freigeschaltet · ${RARITIES[c.rarity].name}`), h('div', { class: 'display', style: 'font-size:20px' }, c.name))));
  });
  for (const q of prog.quests) unlocks.append(h('div', { class: 'panel unlock', style: 'animation-delay:1.5s' }, h('div', { class: 'thumb', style: 'display:grid;place-items:center;font-size:30px;color:var(--gold)' }, '✔'), h('div', null, h('div', { class: 'rname', style: 'color:var(--gold)' }, 'Auftrag erfüllt'), h('div', { style: 'font-weight:800' }, q.text))));
  for (const a of prog.achievements) unlocks.append(h('div', { class: 'panel unlock', style: 'animation-delay:1.7s' }, h('div', { class: 'thumb', style: 'display:grid;place-items:center;font-size:30px;color:var(--gold)' }, '★'), h('div', null, h('div', { class: 'rname', style: 'color:var(--gold)' }, 'Erfolg'), h('div', { style: 'font-weight:800' }, a))));
  const cont = h('button', { class: 'btn gold', style: 'align-self:flex-end;margin-top:8px' }, h('span', null, 'Weiter'));
  const el = h('div', { class: 'results' },
    h('div', { class: 'left' },
      h('div', { class: `place ${win ? 'win' : ''}` }, win ? '#1' : `#${r.placement}`),
      h('div', { class: 'place-sub' }, win ? 'Sieg! Die letzte Stimme im Schleier.' : r.mode.battleRoyale ? `von ${r.totalTeams} ${r.mode.teamSize > 1 ? 'Teams' : 'Spielern'}` : 'Training beendet'),
      h('div', { class: 'muted', style: 'margin-top:8px;font-weight:800' }, `${r.mode.name}${r.landedAt ? ' · Gelandet: ' + r.landedAt : ''}`)),
    h('div', { class: 'right' },
      h('div', { class: 'res-stats' }, stat(r.kills, 'Eliminierungen', 0.2), stat(r.damage, 'Schaden', 0.3), stat(formatTime(r.survival), 'Überlebt', 0.4), stat(r.chests, 'Truhen', 0.5), stat(r.headshots, 'Kopfschuss-Elims', 0.55), stat(`${Math.round(r.distance)} m`, 'Gelaufen', 0.6)),
      xpList, passBox, unlocks, cont));
  cont.addEventListener('click', () => { audio.uiConfirm(); el.remove(); onContinue(); });
  root.append(el);
  // Hochzählen
  const start = performance.now();
  const tick = () => {
    const t = Math.min(1, (performance.now() - start - 1300) / 1200);
    if (t > 0) totalEl.textContent = `+${Math.round(prog.totalXp * (1 - Math.pow(1 - t, 3)))}`;
    passBar.style.width = `${(p.pass.xp / SEASON.xpPerTier) * 100 * Math.max(0, t)}%`;
    if (t < 1 && el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  if (win) {
    const conf = h('div', { class: 'confetti' });
    const cols = ['#ffcf4d', '#b37bff', '#7ef0ff', '#ff5fa2', '#5fd35a'];
    for (let i = 0; i < 120; i++) conf.append(h('i', { style: `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-duration:${2.5 + Math.random() * 3}s;animation-delay:${Math.random() * 1.5}s;transform:rotate(${Math.random() * 360}deg)` }));
    el.append(conf);
  }
  return el;
}
