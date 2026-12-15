import { h, modal, pipLayers, toast, errMsg } from './dom';
import { store, COLORS, RARITY_COLOR, SLOTS, InvItem } from '../state';
import { rpc } from '../supabase';

const SLOT_LABEL: Record<string, string> = { head: 'Head', face: 'Face', neck: 'Neck', feet: 'Feet' };

export async function openAvatarEditor(onSaved: () => void) {
  await store.refreshInventory();
  const me = store.me!;
  let color = me.color;
  const equipped: Record<string, number | null> = { ...me.equipped };
  let tab: string = 'head';
  const preview = h('div');
  const swatches = h('div', { class: 'row', style: { gap: '6px', margin: '8px 0' } });
  const tabs = h('div', { class: 'tabs' });
  const grid = h('div', { class: 'grid', style: { width: 'min(480px, 60vw)' } });
  const ids = () => Object.values(equipped).filter(Boolean).map((inv) => store.inventory.find((i) => i.inv_id === inv)?.item_id).filter(Boolean) as string[];

  const draw = () => {
    preview.replaceChildren(pipLayers(color, ids()));
    swatches.replaceChildren(...Object.entries(COLORS).map(([k, c]) => h('div', { class: 'swatch' + (k === color ? ' on' : ''), style: { background: c }, title: k, onclick: () => { color = k; draw(); } })));
    tabs.replaceChildren(...SLOTS.map((s) => h('button', { class: 'tab' + (s === tab ? ' on' : ''), onclick: () => { tab = s; draw(); } }, SLOT_LABEL[s])));
    const list = store.inventory.filter((i) => i.slot === tab);
    grid.replaceChildren(...(list.length ? list.map((it: InvItem) => {
      const on = equipped[tab] === it.inv_id;
      return h('div', { class: 'card' + (on ? ' sel' : ''), style: { borderColor: RARITY_COLOR[it.rarity] }, title: it.name,
        onclick: () => { equipped[tab] = on ? null : it.inv_id; draw(); } },
        it.frozen ? h('span', { class: 'lock', title: 'Frozen by staff' }, '❄') : null,
        h('img', { src: `assets/items/${it.item_id}.svg`, alt: it.name }),
        h('span', { class: 'r', style: { color: RARITY_COLOR[it.rarity] } }, it.rarity));
    }) : [h('div', { class: 'hint' }, 'Nothing here yet. Visit the Snowflake Boutique!')]));
  };
  draw();
  const save = h('button', { class: 'btn y', onclick: async () => {
    save.disabled = true;
    try {
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(equipped)) if (v) clean[k] = v;
      store.me = await rpc('set_avatar', { p_color: color, p_equipped: clean });
      store.emit(); toast('Looking good!'); close(); onSaved();
    } catch (e) { toast(errMsg(e)); save.disabled = false; }
  } }, '✓ Save outfit');
  const close = modal(h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '20px' } },
    h('div', { style: { background: '#CDEBFF', borderRadius: '18px', padding: '10px 16px', textAlign: 'center' } }, h('h2', {}, me.username), preview, swatches),
    h('div', {}, h('h2', {}, 'Wardrobe'), tabs, grid, h('div', { class: 'row', style: { marginTop: '12px' } }, save))));
}
