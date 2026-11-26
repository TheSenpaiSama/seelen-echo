// Übersetzt Tastatur/Maus in Akteur-Eingaben für den Spieler.
import type { Input } from '../core/input';
import type { Actor } from '../entities/actor';
import type { CameraRig } from './camera';
import type { Settings } from '../core/profile';
import type { EmoteAnim } from '../data/cosmetics';

export const KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', crouch: 'KeyC', crouch2: 'ControlLeft',
  reload: 'KeyR', interact: 'KeyE', drop: 'KeyG', tool: 'KeyX', emote: 'KeyB', inventory: 'Tab', map: 'KeyM', ping: 'KeyZ', shoulder: 'KeyV',
};

export class PlayerController {
  private emoteIdx = 0;
  constructor(private input: Input, private rig: CameraRig) {}

  apply(a: Actor, s: Settings, emotes: EmoteAnim[], dt: number, blocked: boolean) {
    const i = this.input, inp = a.input;
    const ads = !blocked && i.isDown('Mouse2');
    const sens = (i.touchMode ? 0.0042 : 0.0022) * s.sensitivity * (ads ? s.adsSensitivity : 1) * (this.rig.cam.fov / 78);
    if (!blocked) this.rig.look(i.mouseDX * sens, i.mouseDY * sens * (s.invertY ? -1 : 1));
    inp.yaw = this.rig.yaw;
    inp.pitch = this.rig.pitch;
    if (blocked) {
      inp.moveX = inp.moveZ = 0; inp.fire = inp.firePressed = inp.ads = inp.jump = inp.reload = inp.interact = inp.interactHeld = inp.drop = false;
      inp.crouchPressed = false; inp.slot = null; inp.emote = null; inp.deployGlider = false; inp.dive = false; inp.sprint = false;
      return;
    }
    inp.moveZ = (i.isDown(KEYS.forward) ? 1 : 0) - (i.isDown(KEYS.back) ? 1 : 0);
    inp.moveX = (i.isDown(KEYS.right) ? 1 : 0) - (i.isDown(KEYS.left) ? 1 : 0);
    inp.sprint = i.isDown(KEYS.sprint);
    if (i.axis) {
      // Joystick: voll nach vorne gedrückt = Sprinten
      inp.moveX = i.axis.x; inp.moveZ = i.axis.z;
      if (i.axis.z > 0.85) inp.sprint = true;
    }
    inp.jump = i.wasPressed(KEYS.jump);
    inp.deployGlider = i.wasPressed(KEYS.jump);
    inp.dive = i.isDown(KEYS.sprint) || (!!i.axis && i.axis.z > 0.85);
    inp.crouchPressed = i.wasPressed(KEYS.crouch) || i.wasPressed(KEYS.crouch2);
    inp.fire = i.isDown('Mouse0');
    inp.firePressed = i.wasPressed('Mouse0');
    inp.ads = ads;
    inp.reload = i.wasPressed(KEYS.reload);
    inp.interact = i.wasPressed(KEYS.interact);
    inp.interactHeld = i.isDown(KEYS.interact);
    inp.drop = i.wasPressed(KEYS.drop);
    inp.slot = null;
    for (let k = 1; k <= 5; k++) if (i.wasPressed(`Digit${k}`)) inp.slot = k - 1;
    if (i.wasPressed(KEYS.tool) || i.wasPressed('KeyF')) inp.slot = -1;
    if (i.wheel !== 0) {
      const order = [-1, 0, 1, 2, 3, 4].filter((x) => x === -1 || a.inv.slots[x]);
      const idx = order.indexOf(a.inv.selected);
      inp.slot = order[(idx + (i.wheel > 0 ? 1 : -1) + order.length) % order.length];
    }
    inp.emote = null;
    if (i.wasPressed(KEYS.emote) && emotes.length) { inp.emote = emotes[this.emoteIdx % emotes.length]; this.emoteIdx++; }
    if (i.wasPressed(KEYS.shoulder)) this.rig.side *= -1;
    void dt;
  }
}
