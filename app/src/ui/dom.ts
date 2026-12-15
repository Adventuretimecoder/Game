export const ui = document.getElementById('ui')!;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && k !== 'list') (el as any)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

let toastEl: HTMLElement | null = null; let toastT = 0;
export function toast(msg: string, ms = 2600) {
  toastEl?.remove();
  toastEl = h('div', { class: 'toast' }, msg);
  ui.append(toastEl);
  clearTimeout(toastT);
  toastT = window.setTimeout(() => { toastEl && (toastEl.style.opacity = '0'); setTimeout(() => toastEl?.remove(), 300); }, ms);
}

/** Opens a modal panel. Returns a close function. */
export function modal(content: HTMLElement, opts: { onClose?: () => void; closable?: boolean } = {}) {
  const close = () => { ov.remove(); opts.onClose?.(); };
  const panel = h('div', { class: 'panel' }, content);
  if (opts.closable !== false) panel.append(h('button', { class: 'btn iconbtn close', 'aria-label': 'Close', onclick: close }, '✕'));
  const ov = h('div', { class: 'overlay', onclick: (e: Event) => { if (e.target === ov && opts.closable !== false) close(); } }, panel);
  ui.append(ov);
  return close;
}

export function confirmBox(title: string, text: string, okLabel = 'OK'): Promise<boolean> {
  return new Promise((res) => {
    let done = false;
    const c = modal(h('div', { style: { maxWidth: '380px' } }, h('h2', {}, title), h('p', { class: 'hint' }, text),
      h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
        h('button', { class: 'btn', onclick: () => { done = true; c(); res(false); } }, 'Cancel'),
        h('button', { class: 'btn y', onclick: () => { done = true; c(); res(true); } }, okLabel))), { onClose: () => { if (!done) res(false); } });
  });
}

export const asset = (p: string) => `assets/${p}`;
export function pipLayers(color: string, items: string[], view = 'front') {
  const wrap = h('div', { class: 'layers' });
  wrap.append(h('img', { src: asset(`pips/${color}_${view}.svg`), alt: '' }));
  const order = (id: string) => id.startsWith('boots') ? 1 : (id.startsWith('scarf') || id === 'bow_tie') ? 2 : id.startsWith('glasses') ? 3 : 4;
  [...items].sort((a, b) => order(a) - order(b)).forEach((i) => wrap.append(h('img', { src: asset(`items/${i}.svg`), alt: '' })));
  return wrap;
}
export function errMsg(e: unknown) { return e instanceof Error ? e.message : String(e); }
