// Erzeugt docs/DATA.md direkt aus den Spieldaten (Waffen, Seltenheiten, Items, Lootchancen, Sturm).
import { writeFileSync } from 'node:fs';
import { WEAPONS, getWeaponStats, weaponDps, CATEGORY_NAMES, AMMO_NAMES } from '../src/data/weapons';
import { RARITIES, Rarity } from '../src/data/rarity';
import { CONSUMABLES, THROWABLES } from '../src/data/items';
import { RARITY_WEIGHTS, rollLoot, type LootSource } from '../src/data/loot';
import { STORM_PHASES } from '../src/match/storm';
import { Rng } from '../src/core/math';
import { SEASON, PASS_REWARDS } from '../src/data/progression';

const L: string[] = [];
const p = (s = '') => L.push(s);
p('# Spieldaten (automatisch erzeugt)');
p();
p('> Erzeugt mit `npx vite-node scripts/gen-docs.ts` aus `src/data/*`. Nicht von Hand bearbeiten.');
p();
p('## Seltenheiten');
p();
p('| Stufe | Farbe | Schaden | Nachladezeit | Streuung | Rückstoß | Magazin | Lichtstrahl |');
p('|---|---|---|---|---|---|---|---|');
for (const r of RARITIES) p(`| ${r.name} | \`${r.color}\` | ×${r.damage.toFixed(2)} | ×${r.reload.toFixed(2)} | ×${r.spread.toFixed(2)} | ×${r.recoil.toFixed(2)} | ×${r.mag.toFixed(2)} | ${r.beam ? r.beam + ' m' : '–'} |`);
p();
p('Die Faktoren gelten **relativ zur niedrigsten Seltenheit, in der eine Waffe existiert**. Eine legendäre Fernwind AR macht also 22 % mehr Schaden als die gewöhnliche – spürbar, aber nicht übermächtig.');
p();
p('## Waffen');
p();
p('| Waffe | Kategorie | Munition | Modus | Seltenheiten | Schaden | Kopf | Feuerrate | Magazin | Nachladen | Streuung (Hüfte/ADS) | DPS (niedrigste → höchste) |');
p('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const w of WEAPONS) {
  const lo = w.rarities[0], hi = w.rarities[w.rarities.length - 1];
  const s = getWeaponStats(w, lo);
  const dmg = w.projectile?.explosive ? `${w.projectile.explosive.damage} (Fläche ${w.projectile.explosive.radius} m)` : w.pellets ? `${w.damage}×${w.pellets}` : `${w.damage}`;
  p(`| **${w.name}** | ${CATEGORY_NAMES[w.category]} | ${AMMO_NAMES[w.ammo]} | ${w.fireMode} | ${w.rarities.map((r) => RARITIES[r].name).join(', ')} | ${dmg} | ×${w.headMul} | ${w.fireRate}/s | ${s.mag} | ${s.reloadTime.toFixed(1)} s | ${w.spreadHip}° / ${w.spreadAds}° | ${Math.round(weaponDps(w, lo))} → ${Math.round(weaponDps(w, hi))} |`);
}
p();
p('Besonderheiten: **Echo-Lanze** (Mythisch) – Aufladen 0,7 s, durchschlägt bis zu 4 Ziele. **Sturmbringer** (Mythisch) – Treffer springen als Blitz auf bis zu 2 Gegner im Umkreis von 9 m über (12 Schaden). **Prisma-Werfer** – Energiekugeln prallen bis zu 3× ab. Scharfschützengewehre verschießen echte Projektile mit Flugzeit und Fall.');
p();
p('## Verbrauchsgegenstände');
p();
p('| Gegenstand | Seltenheit | Wirkung | Dauer | Stapel |');
p('|---|---|---|---|---|');
for (const c of CONSUMABLES) p(`| ${c.name} | ${RARITIES[c.rarity].name} | ${c.flavor} | ${c.useTime} s | ${c.stack} |`);
p();
p('## Wurfgegenstände');
p();
p('| Gegenstand | Seltenheit | Wirkung | Zünder | Stapel |');
p('|---|---|---|---|---|');
for (const t of THROWABLES) p(`| ${t.name} | ${RARITIES[t.rarity].name} | ${t.flavor} | ${t.fuse} s | ${t.stack} |`);
p();
p('## Lootquellen – Seltenheitsgewichte');
p();
p('| Quelle | ' + RARITIES.map((r) => r.name).join(' | ') + ' |');
p('|---|' + RARITIES.map(() => '---').join('|') + '|');
for (const [src, w] of Object.entries(RARITY_WEIGHTS)) {
  const tot = w.reduce((a, b) => a + b, 0);
  p(`| ${src} | ${w.map((x) => `${((x / tot) * 100).toFixed(x / tot < 0.01 ? 2 : 1)} %`).join(' | ')} |`);
}
p();
p('### Empirische Verteilung (100 000 Würfe je Quelle)');
p();
p('| Quelle | Gegenstände/Wurf | Waffen-Anteil | Ø Waffen-Seltenheit | Mythisch pro 1000 Quellen |');
p('|---|---|---|---|---|');
const rng = new Rng(42);
for (const src of Object.keys(RARITY_WEIGHTS) as LootSource[]) {
  let items = 0, weapons = 0, rsum = 0, mythic = 0;
  const N = 100000;
  for (let i = 0; i < N; i++) {
    const out = rollLoot(rng, src);
    items += out.length;
    for (const it of out) if (it.type === 'weapon') { weapons++; rsum += it.rarity; if (it.rarity === Rarity.Mythic) mythic++; }
  }
  p(`| ${src} | ${(items / N).toFixed(2)} | ${((weapons / items) * 100).toFixed(1)} % | ${weapons ? (rsum / weapons).toFixed(2) : '–'} | ${((mythic / N) * 1000).toFixed(2)} |`);
}
p();
p('## Schleier (Sturm)');
p();
p('| Phase | Wartezeit | Schrumpfdauer | Zielradius | Schaden/s |');
p('|---|---|---|---|---|');
STORM_PHASES.forEach((s, i) => p(`| ${i + 1} | ${s.wait} s | ${s.shrink} s | ${s.radius} m | ${s.damage} |`));
p();
p(`Gesamtdauer bis zum Schließen: ${STORM_PHASES.reduce((a, s) => a + s.wait + s.shrink, 0)} s. Schleier-Schaden trifft direkt die Lebenspunkte (Schilde schützen nicht).`);
p();
p('## Battle Pass');
p();
p(`${SEASON.name}: ${SEASON.tiers} Stufen à ${SEASON.xpPerTier} XP. Kosmetische Belohnungen auf Stufe ${PASS_REWARDS.filter((r) => r.id).map((r) => r.tier).join(', ')}; alle anderen Stufen geben Echo-Splitter.`);
writeFileSync(new URL('../docs/DATA.md', import.meta.url), L.join('\n') + '\n');
console.log('docs/DATA.md geschrieben');
