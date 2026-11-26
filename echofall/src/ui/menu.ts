// Hauptmenü: Spielen (Modi, Party), Spind (Kosmetik ausrüsten), Shop, Battle Pass, Aufträge, Karriere, Einstellungen.
import { h, clear, svgIcon, ICONS } from './dom';
import { profile, DEFAULT_SETTINGS, type Settings } from '../core/profile';
import { MODES, PLANNED_MODES, type ModeId } from '../data/modes';
import { ALL_COSMETICS, CHARACTERS, SLOT_NAMES, cosmetic, type Cosmetic, type CosmeticSlot, type CharacterCosmetic, type EmoteCosmetic } from '../data/cosmetics';
import { RARITIES } from '../data/rarity';
import { SEASON, PASS_REWARDS, DAILY_POOL, WEEKLY_POOL, SEASON_QUESTS, ACHIEVEMENTS, xpForLevel, type QuestDef } from '../data/progression';
import { cosmeticThumb } from './thumbs';
import { audio } from '../audio/audio';
import type { LobbyScene } from '../render/lobby';
import { PERSONALITY_NAMES } from '../ai/bot';

type Tab = 'play' | 'locker' | 'shop' | 'pass' | 'quests' | 'career' | 'settings';
const TAB_NAMES: Record<Tab, string> = { play: 'Spielen', locker: 'Spind', shop: 'Shop', pass: 'Battle Pass', quests: 'Aufträge', career: 'Karriere', settings: 'Einstellungen' };

export class MainMenu {
  readonly el: HTMLDivElement;
  private page: HTMLElement;
  private tabsEl: HTMLElement;
  private tab: Tab = 'play';
  private mode: ModeId;
  private lockerSlot: CosmeticSlot = 'character';
  private lockerFocus: string | null = null;
  private topRight!: HTMLElement;
  onPlay: (mode: ModeId) => void = () => {};
  onSettingsChanged: (s: Settings) => void = () => {};

  constructor(root: HTMLElement, private lobby: LobbyScene) {
    this.mode = profile.data.favoriteMode;
    this.tabsEl = h('div', { class: 'tabs' });
    this.topRight = h('div', { style: 'display:flex;gap:12px;align-items:center' });
    this.page = h('div', { class: 'page' });
    const friendsBtn = h('button', { class: 'icon-btn', title: 'Freunde & Party' }, svgIcon(ICONS.users));
    friendsBtn.addEventListener('click', () => this.friendsModal());
    this.el = h('div', { class: 'menu fade-in' },
      h('div', { class: 'vignette' }),
      h('div', { class: 'topbar' }, h('div', { class: 'brand' }, 'Echofall'), this.tabsEl, h('div', { class: 'spacer' }), this.topRight, friendsBtn),
      this.page,
      h('div', null));
    root.append(this.el);
    profile.onChange(() => this.renderTop());
    this.renderTabs();
    this.renderTop();
    this.show('play');
  }

  setVisible(v: boolean) { this.el.classList.toggle('hidden', !v); }

  private renderTabs() {
    clear(this.tabsEl);
    for (const t of Object.keys(TAB_NAMES) as Tab[]) {
      const b = h('button', { class: `tab ${this.tab === t ? 'active' : ''}` }, TAB_NAMES[t]);
      const hasNew = t === 'quests' && [...profile.data.daily.quests].some((q) => !q.done);
      if (hasNew) b.append(h('span', { class: 'dot' }));
      b.addEventListener('mouseenter', () => audio.uiHover());
      b.addEventListener('click', () => { audio.uiClick(); this.show(t); });
      this.tabsEl.append(b);
    }
  }

  private renderTop() {
    const p = profile.data;
    clear(this.topRight);
    this.topRight.append(
      h('div', { class: 'player-card' }, h('div', { class: 'lvl' }, h('span', null, String(p.level))),
        h('div', null, h('div', { style: 'font-weight:900' }, p.name), h('div', { class: 'bar' }, h('i', { style: `width:${(p.xp / xpForLevel(p.level)) * 100}%` })))),
      h('div', { class: 'currency', title: 'Echo-Splitter (nur durch Spielen verdient)' }, h('div', { class: 'gem' }), String(p.shards)));
  }

  show(t: Tab) {
    this.tab = t;
    this.renderTabs();
    clear(this.page);
    this.page.style.animation = 'none'; void this.page.offsetWidth; this.page.style.animation = '';
    this.lobby.focus = t === 'locker' ? 'locker' : 'lobby';
    if (t !== 'locker') this.lobby.preview('none', profile.data.loadout);
    switch (t) {
      case 'play': this.renderPlay(); break;
      case 'locker': this.renderLocker(); break;
      case 'shop': this.renderShop(); break;
      case 'pass': this.renderPass(); break;
      case 'quests': this.renderQuests(); break;
      case 'career': this.renderCareer(); break;
      case 'settings': this.renderSettings(); break;
    }
    this.updateSquad();
  }

  updateSquad() {
    const mode = MODES.find((m) => m.id === this.mode)!;
    const mates: string[] = [];
    for (let i = 1; i < (this.tab === 'play' ? mode.teamSize : 1); i++) mates.push(this.mateCharacter(i));
    this.lobby.setSquad(profile.data.loadout, mates);
  }

  // ------------------------------------------------------------------ Spielen
  private renderPlay() {
    const modeBox = h('div', { class: 'panel mode-box' });
    const renderModes = () => {
      clear(modeBox);
      modeBox.append(h('div', { class: 'h2', style: 'margin-top:0' }, 'Spielmodus'));
      for (const m of MODES) {
        const card = h('div', { class: `mode-card ${m.id === this.mode ? 'sel' : ''}`, style: `--mc:${m.accent}` },
          h('div', { class: 'mi' }, m.teamSize > 1 ? `${m.teamSize}×` : m.battleRoyale ? '1' : '∞'),
          h('div', null, h('div', { class: 'mt' }, m.name), h('div', { class: 'md' }, m.tagline)));
        card.addEventListener('mouseenter', () => audio.uiHover());
        card.addEventListener('click', () => { audio.uiClick(); this.mode = m.id; profile.data.favoriteMode = m.id; profile.save(); renderModes(); this.updateSquad(); renderParty(); });
        modeBox.append(card);
      }
      modeBox.append(h('div', { class: 'tiny muted', style: 'margin-top:6px' }, 'In Entwicklung: ', PLANNED_MODES.map((p) => p.name).join(' · ')));
    };
    const party = h('div', { class: 'party' });
    const renderParty = () => {
      clear(party);
      const mode = MODES.find((m) => m.id === this.mode)!;
      party.append(h('div', { class: 'h2', style: 'margin:0 0 4px' }, 'Party'));
      const me = cosmetic<CharacterCosmetic>(profile.data.loadout.character);
      party.append(h('div', { class: 'panel member' }, h('div', { class: 'av', style: `background-image:url(${cosmeticThumb(me.id)})` }), h('div', null, h('div', { style: 'font-weight:900' }, profile.data.name), h('div', { class: 'tiny muted' }, `${me.name} · Level ${profile.data.level}`)), h('span', { class: 'chip tag', style: 'background:rgba(255,207,77,.2);color:var(--gold)' }, 'Leiter')));
      const pers = Object.values(PERSONALITY_NAMES);
      for (let i = 1; i < mode.teamSize; i++) {
        const c = cosmetic<CharacterCosmetic>(this.mateCharacter(i));
        party.append(h('div', { class: 'panel member' }, h('div', { class: 'av', style: `background-image:url(${cosmeticThumb(c.id)})` }), h('div', null, h('div', { style: 'font-weight:900' }, `Bot-Team ${i}`), h('div', { class: 'tiny muted' }, `${c.name} · ${pers[i % pers.length]}`)), h('span', { class: 'chip tag' }, 'KI')));
      }
      party.append(h('div', { class: 'notice' }, mode.botsOnly ? 'Offline-Modus: Alle Mitspieler und Gegner sind KI-Bots. Echter Online-Multiplayer ist in Entwicklung (siehe Freunde-Symbol).' : ''));
    };
    renderModes(); renderParty();
    const playBtn = h('button', { class: 'btn gold play-btn' }, h('span', null, 'Spielen', h('small', null, 'Offline gegen Bots')));
    playBtn.addEventListener('mouseenter', () => audio.uiHover());
    playBtn.addEventListener('click', () => { audio.uiConfirm(); this.onPlay(this.mode); });
    const emoteBtn = h('button', { class: 'btn small ghost' }, h('span', null, 'Emote (B)'));
    emoteBtn.addEventListener('click', () => this.playEmote());
    const news = h('div', { class: 'panel news' },
      h('div', { class: 'img' }, h('div', null, h('div', { class: 'chip', style: 'background:rgba(0,0,0,.35)' }, 'Saison 1'), h('div', { class: 'display' }, SEASON.name.split(':')[1]?.trim() ?? SEASON.name))),
      h('div', { class: 'body' }, 'Der Schleier hat Aurelis verschluckt. Lande auf der Insel, finde mythische Waffen wie die ', h('b', null, 'Echo-Lanze'), ' und sei die letzte Stimme, die noch zu hören ist. Kein Baumodus – nur Bewegung, Gunplay und Taktik.'));
    this.page.append(news, h('div', { class: 'play-layout' }, h('div', { class: 'play-row' }, h('div', { style: 'display:flex;flex-direction:column;gap:10px' }, party, emoteBtn), h('div', { style: 'display:flex;flex-direction:column;align-items:flex-end;gap:14px' }, modeBox, playBtn))));
  }

  /** Unterschiedliche Charaktere für Bot-Teammitglieder (nie derselbe wie der Spieler). */
  private mateCharacter(i: number): string {
    const pool = CHARACTERS.map((c) => c.id).filter((id) => id !== profile.data.loadout.character);
    return pool[(i * 2 + 1) % pool.length];
  }

  playEmote() {
    const em = profile.data.loadout.emotes;
    if (!em.length) return;
    const id = em[Math.floor(Math.random() * em.length)];
    this.lobby.emote(cosmetic<EmoteCosmetic>(id).anim);
  }

  // ------------------------------------------------------------------ Spind
  private renderLocker() {
    const lo = profile.data.loadout;
    const slots: CosmeticSlot[] = ['character', 'backpack', 'glider', 'tool', 'wrap', 'emote'];
    const list = h('div', { class: 'slot-list' });
    for (const s of slots) {
      const id = s === 'emote' ? lo.emotes[0] : (lo as unknown as Record<string, string>)[s];
      const c = id ? cosmetic<Cosmetic>(id) : null;
      const b = h('div', { class: `panel slot-btn ${this.lockerSlot === s ? 'active' : ''}` },
        h('div', { class: `sthumb rcard rar-${c?.rarity ?? 0}`, style: c ? `background-image:url(${cosmeticThumb(c.id)})` : '' }),
        h('div', null, h('div', { class: 'sl' }, SLOT_NAMES[s]), h('div', { class: 'sn' }, s === 'emote' ? `${lo.emotes.length} gewählt` : c?.name ?? '—')));
      b.addEventListener('click', () => { audio.uiClick(); this.lockerSlot = s; this.lockerFocus = null; this.show('locker'); });
      list.append(b);
    }
    const items = ALL_COSMETICS.filter((c) => c.slot === this.lockerSlot);
    const grid = h('div', { class: 'grid' });
    for (const c of items) {
      const owned = profile.owns(c.id);
      const equipped = this.lockerSlot === 'emote' ? lo.emotes.includes(c.id) : (lo as unknown as Record<string, string>)[this.lockerSlot] === c.id;
      const card = h('div', { class: `rcard rar-${c.rarity} item-card ${owned ? '' : 'locked'} ${equipped ? 'equipped' : ''}` },
        h('div', { class: 'thumb', style: `background-image:url(${cosmeticThumb(c.id)})` }),
        h('div', { class: 'meta' }, h('div', { class: `rname rar-${c.rarity}` }, RARITIES[c.rarity].name), h('div', { class: 'nm' }, c.name)),
        equipped ? h('div', { class: 'eq' }, 'Ausgerüstet') : null,
        !owned ? h('div', { class: 'lock' }, c.source === 'shop' ? `Shop · ${c.price}` : c.source === 'pass' ? 'Battle Pass' : c.source === 'quest' ? 'Auftrag' : '') : null);
      card.addEventListener('mouseenter', () => { audio.uiHover(); this.lockerFocus = c.id; renderDetail(); });
      card.addEventListener('click', () => {
        if (!owned) { audio.uiClick(); this.lockerFocus = c.id; renderDetail(); return; }
        audio.uiConfirm();
        if (this.lockerSlot === 'emote') {
          const i = lo.emotes.indexOf(c.id);
          if (i >= 0) { if (lo.emotes.length > 1) lo.emotes.splice(i, 1); } else { lo.emotes.push(c.id); if (lo.emotes.length > 4) lo.emotes.shift(); }
          this.lobby.emote((c as EmoteCosmetic).anim);
        } else (lo as unknown as Record<string, string>)[this.lockerSlot] = c.id;
        profile.save();
        this.updateSquad();
        this.previewSlot();
        this.show('locker');
      });
      grid.append(card);
    }
    const detail = h('div', { class: 'panel detail' });
    const renderDetail = () => {
      clear(detail);
      const c = this.lockerFocus ? cosmetic<Cosmetic>(this.lockerFocus) : null;
      if (!c) { detail.append(h('div', { class: 'h2' }, SLOT_NAMES[this.lockerSlot]), h('div', { class: 'muted' }, 'Fahre über einen Gegenstand für Details. Ziehe am Charakter, um ihn zu drehen.'), h('div', { class: 'notice' }, 'Kosmetik bietet keinerlei spielerische Vorteile.')); return; }
      detail.append(h('div', { class: `rcard rar-${c.rarity} bigthumb`, style: `background-image:url(${cosmeticThumb(c.id)})` }),
        h('div', { class: `rname rar-${c.rarity}` }, `${RARITIES[c.rarity].name} · ${SLOT_NAMES[c.slot]}`),
        h('div', { class: 'h2', style: 'margin:0' }, c.name),
        h('div', { class: 'muted' }, c.slot === 'character' ? (c as CharacterCosmetic).title : ''),
        h('div', { class: 'muted', style: 'font-style:italic' }, c.description),
        h('div', { class: 'tiny muted' }, profile.owns(c.id) ? 'Im Besitz' : c.source === 'shop' ? `Im Shop erhältlich (${c.price} Splitter, wenn im Angebot)` : c.source === 'pass' ? 'Freischaltbar im Battle Pass (kostenlos durch Spielen)' : 'Belohnung eines Saisonauftrags'));
    };
    renderDetail();
    this.previewSlot();
    this.page.append(h('div', { class: 'locker-layout' }, list, h('div', { class: 'page-scroll' }, h('div', { class: 'h1' }, 'Spind'), h('p', { class: 'sub' }, SLOT_NAMES[this.lockerSlot]), grid), detail));
  }

  private previewSlot() {
    const lo = profile.data.loadout;
    this.lobby.preview(this.lockerSlot === 'glider' ? 'glider' : this.lockerSlot === 'tool' ? 'tool' : this.lockerSlot === 'wrap' ? 'wrap' : 'none', lo);
  }

  // ------------------------------------------------------------------ Shop
  private renderShop() {
    profile.refreshRotations();
    const grid = h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,minmax(180px,1fr))' });
    for (const id of profile.data.shop.items) {
      const c = cosmetic<Cosmetic>(id);
      const owned = profile.owns(id);
      const btn = h('button', { class: `btn small ${owned ? 'ghost' : 'gold'}`, style: 'margin:8px' }, h('span', null, owned ? 'Im Besitz' : `${c.price} ◆`));
      if (owned || profile.data.shards < c.price) btn.setAttribute('disabled', 'true');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (profile.buy(id)) { audio.uiConfirm(); this.show('shop'); } else audio.uiClick();
      });
      grid.append(h('div', { class: `rcard rar-${c.rarity} item-card`, style: 'height:240px' },
        h('div', { class: 'thumb', style: `background-image:url(${cosmeticThumb(c.id)})` }),
        h('div', { class: 'meta' }, h('div', { class: `rname rar-${c.rarity}` }, `${RARITIES[c.rarity].name} · ${SLOT_NAMES[c.slot]}`), h('div', { class: 'nm' }, c.name)), btn));
    }
    const now = new Date(), tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const hrs = Math.floor((tomorrow.getTime() - now.getTime()) / 3600000);
    this.page.append(h('div', { class: 'page-scroll' }, h('div', { class: 'h1' }, 'Shop'),
      h('p', { class: 'sub' }, `Tägliches Angebot · neue Auswahl in ${hrs} Std. · Bezahlt wird ausschließlich mit Echo-Splittern, die du durch Spielen verdienst. Kein Echtgeld, keine Vorteile.`), grid));
  }

  // ------------------------------------------------------------------ Battle Pass
  private renderPass() {
    const p = profile.data;
    const track = h('div', { class: 'pass-track' });
    for (const r of PASS_REWARDS) {
      const claimed = p.pass.tier >= r.tier;
      const cur = p.pass.tier + 1 === r.tier;
      let tile: HTMLElement;
      if (r.id) {
        const c = cosmetic<Cosmetic>(r.id);
        tile = h('div', { class: `rcard rar-${c.rarity} tier ${claimed ? 'claimed' : ''} ${cur ? 'cur' : ''}`, title: c.name },
          h('div', { class: 'thumb', style: `position:absolute;inset:8px 8px 26px;background-image:url(${cosmeticThumb(c.id)});background-size:contain;background-repeat:no-repeat;background-position:center` }),
          h('div', { class: 'tn' }, `${r.tier} · ${c.name}`));
      } else {
        tile = h('div', { class: `rcard rar-1 tier ${claimed ? 'claimed' : ''} ${cur ? 'cur' : ''}`, style: 'display:flex;flex-direction:column' }, h('div', { class: 'shard-tile' }, `◆ ${r.shards}`), h('div', { class: 'tn' }, String(r.tier)));
      }
      track.append(tile);
    }
    setTimeout(() => { const c = track.querySelector('.cur') as HTMLElement | null; if (c) track.scrollLeft = c.offsetLeft - 200; }, 30);
    this.page.append(h('div', { class: 'page-scroll' },
      h('div', { class: 'h1' }, 'Battle Pass'),
      h('p', { class: 'sub' }, `${SEASON.name} · komplett kostenlos – jede Stufe wird durch Erfahrung aus Runden und Aufträgen freigeschaltet.`),
      h('div', { class: 'panel', style: 'padding:16px;display:flex;align-items:center;gap:20px' },
        h('div', { class: 'display', style: 'font-size:54px;color:var(--gold)' }, String(p.pass.tier)),
        h('div', { style: 'flex:1' }, h('div', { style: 'font-weight:900' }, p.pass.tier >= SEASON.tiers ? 'Battle Pass abgeschlossen!' : `Stufe ${p.pass.tier + 1} – ${p.pass.xp} / ${SEASON.xpPerTier} XP`), h('div', { class: 'bar', style: 'height:14px;margin-top:8px' }, h('i', { style: `width:${(p.pass.xp / SEASON.xpPerTier) * 100}%` })))),
      track));
  }

  // ------------------------------------------------------------------ Aufträge
  private renderQuests() {
    profile.refreshRotations();
    const p = profile.data;
    const block = (title: string, list: { id: string; progress: number; done: boolean }[], defs: readonly QuestDef[]) => {
      const out = h('div', null, h('div', { class: 'h2' }, title));
      for (const q of list) {
        const d = defs.find((x) => x.id === q.id);
        if (!d) continue;
        out.append(h('div', { class: `panel quest ${q.done ? 'done' : ''}` },
          h('div', { class: 'qt' }, h('div', { class: 'qn' }, d.text), h('div', { class: 'bar' }, h('i', { style: `width:${(q.progress / d.goal) * 100}%` })), h('div', { class: 'tiny muted', style: 'margin-top:4px' }, `${Math.floor(q.progress)} / ${d.goal}${d.reward ? ` · Belohnung: ${cosmetic(d.reward).name}` : ''}`)),
          h('div', { class: 'xp' }, `+${d.xp} XP${d.shards ? ` · ◆${d.shards}` : ''}`)));
      }
      return out;
    };
    this.page.append(h('div', { class: 'page-scroll', style: 'max-width:900px' }, h('div', { class: 'h1' }, 'Aufträge'), h('p', { class: 'sub' }, 'Fortschritt wird am Ende jeder Runde verbucht.'),
      block('Täglich', p.daily.quests, DAILY_POOL), block('Wöchentlich', p.weekly.quests, WEEKLY_POOL), block('Saison', p.season, SEASON_QUESTS)));
  }

  // ------------------------------------------------------------------ Karriere
  private renderCareer() {
    const s = profile.data.stats;
    const kd = s.deaths ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
    const stat = (v: string | number, l: string) => h('div', { class: 'panel stat' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'l' }, l));
    const grid = h('div', { class: 'stats-grid' },
      stat(s.matches, 'Runden'), stat(s.wins, 'Siege'), stat(s.matches ? `${Math.round((s.wins / s.matches) * 100)}%` : '0%', 'Siegquote'), stat(s.top10, 'Top 10'),
      stat(s.kills, 'Eliminierungen'), stat(kd, 'K/D'), stat(s.headshots, 'Kopfschuss-Elims'), stat(s.bestKills, 'Meiste Elims (Runde)'),
      stat(s.damage, 'Schaden gesamt'), stat(s.chests, 'Truhen geöffnet'), stat(`${(s.distance / 1000).toFixed(1)} km`, 'Gelaufen'), stat(`${Math.round(s.playSeconds / 60)} min`, 'Spielzeit'));
    const ach = h('div', { class: 'stats-grid' });
    for (const a of ACHIEVEMENTS) {
      const got = profile.data.achievements.includes(a.id);
      ach.append(h('div', { class: `panel ach ${got ? '' : 'locked'}` }, h('div', { class: 'medal' }, got ? '★' : '?'), h('div', null, h('div', { style: 'font-weight:900' }, a.name), h('div', { class: 'tiny muted' }, a.text))));
    }
    const modes = h('div', { class: 'stats-grid' });
    for (const m of MODES.filter((x) => x.battleRoyale)) {
      const st = s.byMode[m.id] ?? { matches: 0, wins: 0, kills: 0 };
      modes.append(h('div', { class: 'panel stat' }, h('div', { class: 'l', style: `color:${m.accent}` }, m.name), h('div', { class: 'v', style: 'font-size:24px' }, `${st.wins} Siege`), h('div', { class: 'tiny muted' }, `${st.matches} Runden · ${st.kills} Elims`)));
    }
    this.page.append(h('div', { class: 'page-scroll' }, h('div', { class: 'h1' }, 'Karriere'), h('p', { class: 'sub' }, `Level ${profile.data.level} · ${profile.data.totalXp.toLocaleString('de-DE')} XP insgesamt`), grid, h('div', { class: 'h2' }, 'Modi'), modes, h('div', { class: 'h2' }, 'Erfolge'), ach));
  }

  // ------------------------------------------------------------------ Einstellungen
  renderSettings(container: HTMLElement = this.page) {
    const s = profile.data.settings;
    const apply = () => { profile.save(); this.onSettingsChanged(s); };
    const range = (label: string, key: keyof Settings, min: number, max: number, step: number, fmt = (v: number) => v.toFixed(2)) => {
      const val = h('span', { class: 'val' }, fmt(s[key] as number));
      const inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(s[key]) }) as HTMLInputElement;
      inp.addEventListener('input', () => { (s as unknown as Record<string, number>)[key] = parseFloat(inp.value); val.textContent = fmt(parseFloat(inp.value)); apply(); });
      return h('div', { class: 'setting' }, h('label', null, label), h('div', { style: 'display:flex;align-items:center;gap:8px' }, inp, val));
    };
    const toggle = (label: string, key: keyof Settings) => {
      const t = h('button', { class: `toggle ${s[key] ? 'on' : ''}` });
      t.addEventListener('click', () => { (s as unknown as Record<string, boolean>)[key] = !s[key]; t.classList.toggle('on'); audio.uiClick(); apply(); });
      return h('div', { class: 'setting' }, h('label', null, label), t);
    };
    const select = (label: string, key: keyof Settings, opts: [string, string][]) => {
      const sel = h('select', null, ...opts.map(([v, n]) => h('option', { value: v, selected: String(s[key]) === v ? 'selected' : undefined }, n))) as HTMLSelectElement;
      sel.addEventListener('change', () => { (s as unknown as Record<string, unknown>)[key] = isNaN(+sel.value) ? sel.value : +sel.value; audio.uiClick(); apply(); });
      return h('div', { class: 'setting' }, h('label', null, label), sel);
    };
    const nameInput = h('input', { value: profile.data.name, maxlength: '16', style: 'background:var(--bg-2);color:var(--text);border:1px solid var(--line-2);border-radius:8px;padding:6px 10px;font-weight:800;font-family:inherit' }) as HTMLInputElement;
    nameInput.addEventListener('change', () => { profile.data.name = nameInput.value.trim().slice(0, 16) || 'Spieler'; profile.save(); });
    const reset = h('button', { class: 'btn small ghost' }, h('span', null, 'Standardwerte'));
    reset.addEventListener('click', () => { Object.assign(s, DEFAULT_SETTINGS); apply(); clear(container); this.renderSettings(container); });
    const wipe = h('button', { class: 'btn small ghost' }, h('span', null, 'Profil zurücksetzen'));
    wipe.addEventListener('click', () => { if (confirm('Wirklich das gesamte Profil (Fortschritt, Freischaltungen) zurücksetzen?')) { profile.reset(); this.show('settings'); } });
    const k = (key: string, what: string) => [h('div', null, h('kbd', null, key)), h('div', { class: 'muted' }, what)];
    container.append(h('div', { class: 'page-scroll' }, h('div', { class: 'h1' }, 'Einstellungen'),
      h('div', { class: 'settings' },
        h('div', { class: 'panel', style: 'padding:6px 18px 12px' }, h('div', { class: 'h2' }, 'Steuerung'),
          range('Mausempfindlichkeit', 'sensitivity', 0.2, 3, 0.05), range('Empfindlichkeit beim Zielen', 'adsSensitivity', 0.2, 1.5, 0.05), toggle('Y-Achse invertieren', 'invertY'), toggle('Munition automatisch aufheben', 'autoPickup'),
          h('div', { class: 'setting' }, h('label', null, 'Spielername'), nameInput)),
        h('div', { class: 'panel', style: 'padding:6px 18px 12px' }, h('div', { class: 'h2' }, 'Grafik'),
          select('Qualität (wirkt ab nächster Runde)', 'quality', [['low', 'Niedrig'], ['medium', 'Mittel'], ['high', 'Hoch']]),
          range('Renderauflösung', 'renderScale', 0.5, 1, 0.05, (v) => `${Math.round(v * 100)}%`), range('Sichtweite', 'viewDistance', 300, 1500, 50, (v) => `${v} m`),
          range('Sichtfeld (FOV)', 'fov', 60, 100, 1, (v) => `${v}°`), toggle('Schatten', 'shadows'), range('Kamerawackeln', 'cameraShake', 0, 1.5, 0.1), toggle('Schadenszahlen', 'damageNumbers'), toggle('FPS anzeigen', 'showFps')),
        h('div', { class: 'panel', style: 'padding:6px 18px 12px' }, h('div', { class: 'h2' }, 'Audio'),
          range('Gesamt', 'masterVolume', 0, 1, 0.05, (v) => `${Math.round(v * 100)}`), range('Musik', 'musicVolume', 0, 1, 0.05, (v) => `${Math.round(v * 100)}`), range('Effekte', 'sfxVolume', 0, 1, 0.05, (v) => `${Math.round(v * 100)}`)),
        h('div', { class: 'panel', style: 'padding:6px 18px 12px' }, h('div', { class: 'h2' }, 'Bots'),
          select('Schwierigkeit', 'botDifficulty', [['easy', 'Einfach'], ['normal', 'Normal'], ['hard', 'Schwer'], ['expert', 'Experte']]),
          range('Anzahl Bots (Battle Royale)', 'botCount', 5, 49, 1, (v) => String(v)),
          h('div', { class: 'tiny muted', style: 'padding:8px 0' }, 'Bots sehen nur, was in ihrer Sichtlinie liegt, und hören Schüsse/Schritte ungenau – keine Wallhacks.')),
        h('div', { class: 'panel', style: 'padding:6px 18px 12px' }, h('div', { class: 'h2' }, 'Tastenbelegung'),
          h('div', { class: 'keys' }, ...k('WASD', 'Bewegen'), ...k('Maus', 'Umsehen / Zielen (rechts) / Schießen (links)'), ...k('Shift', 'Sprinten · im Freifall: Sturzflug'), ...k('Leertaste', 'Springen · Über Kanten klettern · Gleiter öffnen'),
            ...k('C / Strg', 'Ducken · im Sprint: Rutschen'), ...k('R', 'Nachladen'), ...k('E', 'Interagieren / Halten: Truhe öffnen, Wiederbeleben'), ...k('1–5 / Mausrad', 'Slot wählen'), ...k('X / F', 'Erntewerkzeug'),
            ...k('G', 'Gegenstand ablegen'), ...k('TAB', 'Inventar'), ...k('M', 'Karte'), ...k('Z', 'Markierung setzen'), ...k('B', 'Emote'), ...k('V', 'Schulter wechseln'), ...k('ESC', 'Pause'))),
        h('div', { class: 'panel', style: 'padding:14px 18px;display:flex;gap:10px;align-items:center' }, reset, wipe))));
  }

  private friendsModal() {
    audio.uiClick();
    const close = h('button', { class: 'btn gold small' }, h('span', null, 'Verstanden'));
    const bg = h('div', { class: 'modal-bg' }, h('div', { class: 'panel modal' },
      h('div', { class: 'h2', style: 'margin-top:0' }, 'Freunde & Online'),
      h('p', null, 'Online-Dienste (Freundesliste, Gruppen, Matchmaking, Server) sind ', h('b', null, 'noch nicht verfügbar'), '.'),
      h('p', { class: 'muted' }, 'ECHOFALL läuft aktuell vollständig lokal: Alle anderen Spieler sind KI-Bots, auch deine Teammitglieder in Duo/Trio/Squad. Die Spiellogik ist bereits vom Rendering getrennt (Eingaben → Simulation), damit ein autoritativer Server später dieselben Systeme nutzen kann. Details: docs/MULTIPLAYER.md.'),
      h('div', { class: 'notice' }, 'Wir behaupten nichts, was nicht existiert: Es gibt derzeit keinen Online-Multiplayer.'),
      h('div', { style: 'margin-top:16px;text-align:right' }, close)));
    close.addEventListener('click', () => bg.remove());
    bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
    document.getElementById('ui')!.append(bg);
  }
}
