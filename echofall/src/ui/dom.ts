// Kleine DOM-Helfer für deklaratives UI ohne Framework.
type Attrs = Record<string, unknown> & { class?: string; style?: string; onclick?: (e: MouseEvent) => void };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'html') el.innerHTML = String(v);
      else el.setAttribute(k, String(v));
    }
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function clear(el: Element) { while (el.firstChild) el.removeChild(el.firstChild); }

export function svgIcon(path: string, viewBox = '0 0 24 24'): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', viewBox);
  s.innerHTML = path;
  return s;
}

export const ICONS = {
  gear: '<path d="M12 8a4 4 0 100 8 4 4 0 000-8zm9.4 5.1l-2-.3a7.6 7.6 0 00-.6-1.5l1.2-1.6-1.7-1.7-1.6 1.2a7.6 7.6 0 00-1.5-.6l-.3-2h-2.4l-.3 2a7.6 7.6 0 00-1.5.6L9.1 6l-1.7 1.7 1.2 1.6a7.6 7.6 0 00-.6 1.5l-2 .3v2.4l2 .3c.1.5.3 1 .6 1.5l-1.2 1.6L9.1 18l1.6-1.2c.5.3 1 .5 1.5.6l.3 2h2.4l.3-2c.5-.1 1-.3 1.5-.6l1.6 1.2 1.7-1.7-1.2-1.6c.3-.5.5-1 .6-1.5l2-.3z"/>',
  users: '<path d="M9 11a4 4 0 100-8 4 4 0 000 8zm7 0a3 3 0 100-6 3 3 0 000 6zM2 20c0-3.3 3.1-6 7-6s7 2.7 7 6H2zm14.5 0c0-1.7-.6-3.2-1.7-4.4 3.5.3 6.2 2 6.2 4.4h-4.5z"/>',
  skull: '<path d="M12 2C7 2 3 5.6 3 10.5c0 2.6 1.2 4.6 3 5.9V20h2.5v-2h2v2h3v-2h2v2H18v-3.6c1.8-1.3 3-3.3 3-5.9C21 5.6 17 2 12 2zM8.5 13a2 2 0 110-4 2 2 0 010 4zm7 0a2 2 0 110-4 2 2 0 010 4z"/>',
  person: '<path d="M12 12a5 5 0 100-10 5 5 0 000 10zm0 2c-5 0-9 2.5-9 6v2h18v-2c0-3.5-4-6-9-6z"/>',
  exit: '<path d="M10 3H4v18h6v-2H6V5h4zm5 4l-1.4 1.4 2.6 2.6H8v2h8.2l-2.6 2.6L15 17l5-5z"/>',
  map: '<path d="M15 4l-6-2-6 2v18l6-2 6 2 6-2V2zm0 15.8l-6-2V4.2l6 2z"/>',
};
