// Tastatur-/Maus-Eingabe mit Pointer-Lock. Gibt pro Frame Bewegungs-Deltas und Tastenflanken aus.
export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private released = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  locked = false;
  enabled = true;
  /** Touch-Bedienung aktiv (Handy/Tablet): kein Pointer-Lock, Joystick statt WASD */
  readonly touchMode = isTouchDevice();
  /** Analoger Bewegungsvektor vom virtuellen Joystick (x = rechts, z = vorwärts), null = keine Eingabe */
  axis: { x: number; z: number } | null = null;
  private canvas: HTMLElement;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'Tab' || e.code === 'Space' || (e.code.startsWith('Arrow') && this.locked)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.released.add(e.code);
    });
    window.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      const code = `Mouse${e.button}`;
      if (!this.down.has(code)) this.pressed.add(code);
      this.down.add(code);
    });
    window.addEventListener('mouseup', (e) => {
      const code = `Mouse${e.button}`;
      this.down.delete(code);
      this.released.add(code);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked || this.touchMode) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    window.addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    window.addEventListener('contextmenu', (e) => { if (this.locked) e.preventDefault(); });
    window.addEventListener('blur', () => this.down.clear());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) this.down.clear();
    });
  }

  /** Umsehen per Touch (Pixel-Deltas, werden wie Mausbewegungen verarbeitet). */
  addLook(dx: number, dy: number) { this.mouseDX += dx; this.mouseDY += dy; }

  requestLock() {
    if (this.touchMode) { this.locked = true; return; }
    if (document.pointerLockElement === this.canvas) return;
    try {
      const r = (this.canvas as any).requestPointerLock?.({ unadjustedMovement: false });
      if (r && typeof r.catch === 'function') r.catch(() => { /* Nutzer muss erneut klicken */ });
    } catch { /* nicht unterstützt */ }
  }
  exitLock() {
    if (this.touchMode) { this.locked = false; return; }
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isDown(code: string) { return this.down.has(code); }
  wasPressed(code: string) { return this.pressed.has(code); }
  wasReleased(code: string) { return this.released.has(code); }

  /** Simulierter Tastendruck (für automatisierte Tests). */
  simulate(code: string, down: boolean) {
    if (down) { if (!this.down.has(code)) this.pressed.add(code); this.down.add(code); }
    else { this.down.delete(code); this.released.add(code); }
  }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}

export function isTouchDevice(): boolean {
  try { return matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0); } catch { return false; }
}
