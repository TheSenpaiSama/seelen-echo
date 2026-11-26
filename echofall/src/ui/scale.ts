// Skaliert die gesamte Oberfläche auf kleinen Touch-Bildschirmen auf eine virtuelle Höhe von 640 px.
// (Die APK setzt die Layoutbreite über das Viewport-Meta-Tag; eingebettete Webansichten ignorieren das –
// dann greift diese Transform-Skalierung.)
export const uiView = { scale: 1, w: innerWidth, h: innerHeight };

export function applyUiScale(root: HTMLElement, touch: boolean) {
  const update = () => {
    const H = 640;
    const s = touch && innerHeight < 600 ? innerHeight / H : 1;
    uiView.scale = s;
    uiView.w = innerWidth / s;
    uiView.h = innerHeight / s;
    if (s === 1) { root.style.transform = ''; root.style.width = ''; root.style.height = ''; return; }
    root.style.transformOrigin = '0 0';
    root.style.transform = `scale(${s})`;
    root.style.width = `${uiView.w}px`;
    root.style.height = `${uiView.h}px`;
  };
  update();
  addEventListener('resize', update);
  addEventListener('orientationchange', () => setTimeout(update, 200));
}
