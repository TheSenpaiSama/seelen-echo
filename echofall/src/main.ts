// Einstiegspunkt.
import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';
import './ui/styles.css';
import { Game } from './game/game';
import { profile } from './core/profile';
import { getWeapon } from './data/weapons';
import { loadCharacterData } from './render/charFormat';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

function fail(err: unknown) {
  console.error(err);
  ui.innerHTML = `<div class="title-screen"><div class="logo" style="font-size:64px">Echofall</div><p style="max-width:560px;text-align:center">Das Spiel konnte nicht gestartet werden. WebGL wird benötigt.<br><small>${String(err)}</small></p></div>`;
}

// Figurendaten entpacken (gzip im Browser), dann starten
loadCharacterData().catch((e) => console.warn('Figurendaten nicht geladen', e)).finally(() => {
  try {
    const game = new Game(canvas, ui);
    // Debug-/Test-Schnittstelle (wird von automatisierten Tests genutzt)
    (window as unknown as { __echofall: unknown }).__echofall = { game, profile, getWeapon };
  } catch (err) { fail(err); }
});
