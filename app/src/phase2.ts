// Phase 2: daily reward, shop, bag, trading.
import { features } from './features';
import type { Game } from './game';
import { h, modal, toast, errMsg, confirmBox, pipLayers } from './ui/dom';
import { rpc, sb } from './supabase';
import { store, RARITY_COLOR, InvItem } from './state';
import { RoomNet } from './net/roomNet';

const itemCard = (itemId: string, rarity: string, extra: { sel?: boolean; onclick?: () => void; label?: string; frozen?: boolean } = {}) =>
  h('div', { class: 'card' + (extra.sel ? ' sel' : ''), style: { borderColor: RARITY_COLOR[rarity] }, onclick: extra.onclick },
    extra.frozen ? h('span', { class: 'lock', title: 'Frozen by staff' }, '❄') : null,
    h('img', { src: `assets/items/${itemId}.svg`, alt: '' }),
    h('span', { class: 'r', style: { color: RARITY_COLOR[rarity] } }, extra.label ?? rarity));

// ---------- daily reward
features.topButtons.push((g: Game) => {
  const b = h('button', { class: 'btn iconbtn', 'aria-label': 'Daily reward', style: { display: 'none' } }, '🎁');
  const check = async () => { try { const s = await rpc<{ available: boolean }>('daily_status'); b.style.display = s.available ? '' : 'none'; } catch { /* ignore */ } };
  b.onclick = async () => {
    try {
      const r = await rpc<{ coins: number; streak: number }>('claim_daily');
      await store.refreshMe();
      modal(h('div', { style: { textAlign: 'center', minWidth: '260px' } }, h('div', { style: { fontSize: '56px' } }, '🎁'), h('h2', {}, `+${r.coins} Snow Coins!`),
        h('p', { class: 'hint' }, `Day ${r.streak} streak. Come back tomorrow for more.`)));
      b.style.display = 'none';
    } catch (e) { toast(errMsg(e)); check(); }
  };
  check();
  return b;
});

// ---------- shop
features.shop = async () => {
  let items: any[] = [];
  const grid = h('div', { class: 'grid', style: { width: 'min(620px, 82vw)' } });
  const coins = h('span', { class: 'h' });
  const draw = () => {
    coins.textContent = `🪙 ${store.me!.coins.toLocaleString()}`;
    grid.replaceChildren(...items.map((it) => h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', width: '96px' } },
      itemCard(it.id, it.rarity, { onclick: () => buy(it) }),
      h('div', { class: 'hint', style: { textAlign: 'center', fontSize: '12px' } }, it.name),
      h('button', { class: 'btn y', style: { padding: '4px 10px', fontSize: '14px' }, onclick: () => buy(it) }, `🪙 ${it.price}`),
      it.owned ? h('div', { class: 'hint', style: { fontSize: '11px' } }, `You have ${it.owned}`) : null)));
  };
  const buy = async (it: any) => {
    if (!(await confirmBox(`Buy ${it.name}?`, `${it.description} It costs ${it.price} Snow Coins.`, 'Buy'))) return;
    try { await rpc('buy_item', { p_item: it.id }); await store.refreshMe(); items = await rpc('get_shop'); draw(); toast(`You got the ${it.name}! Wear it from the 👕 wardrobe.`); }
    catch (e) { toast(errMsg(e)); }
  };
  modal(h('div', {}, h('div', { class: 'row', style: { justifyContent: 'space-between', marginRight: '50px' } }, h('h2', {}, 'Snowflake Boutique'), coins), grid));
  try { items = await rpc('get_shop'); draw(); } catch (e) { toast(errMsg(e)); }
};

// ---------- bag
features.bottomButtons.push((g: Game) => h('button', { class: 'btn iconbtn', 'aria-label': 'Bag', onclick: async () => {
  const inv = await store.refreshInventory();
  const detail = h('div', { class: 'hint', style: { minHeight: '40px', marginTop: '8px' } }, 'Tap an item to see details.');
  const grid = h('div', { class: 'grid', style: { width: 'min(560px, 80vw)' } }, ...inv.map((it) => itemCard(it.item_id, it.rarity, { frozen: it.frozen,
    onclick: () => { detail.replaceChildren(h('b', {}, it.name), ` · ${it.rarity} · ${it.slot} · IT-${it.inv_id}`, h('br'), it.frozen ? '❄ Frozen by staff while they check something.' : it.tradable ? 'Can be traded.' : 'Cannot be traded.'); } })));
  modal(h('div', {}, h('h2', {}, `My bag · ${inv.length} items`), h('div', { class: 'hint' }, `🪙 ${store.me!.coins.toLocaleString()} Snow Coins`), grid, detail,
    h('button', { class: 'btn', style: { marginTop: '8px' }, onclick: () => tradeHistory() }, 'Trade history')));
} }, '🎒'));

async function tradeHistory() {
  const rows = await rpc<any[]>('get_my_trades');
  modal(h('div', { style: { minWidth: '320px' } }, h('h2', {}, 'My trades'), rows.length ? h('div', {}, ...rows.map((r) =>
    h('div', { class: 'row', style: { justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #E3E8F0' } },
      h('span', {}, h('b', {}, r.code), ` with ${r.other}`), h('span', { class: 'hint' }, `${r.status} · ${new Date(r.created_at).toLocaleDateString()}`)))) : h('p', { class: 'hint' }, 'No trades yet.')));
}

// ---------- player card (Phase 3 adds friend/block/report)
export const cardActions: ((g: Game, id: string, name: string, close: () => void) => HTMLElement | null)[] = [];
features.playerCard = async (g: Game, id: string) => {
  const [l] = await RoomNet.looks([id]); if (!l) return;
  const actions = h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '10px' } });
  const close = modal(h('div', { style: { textAlign: 'center', minWidth: '260px' } }, pipLayers(l.color, l.items), h('h2', {}, l.username), actions));
  actions.append(h('button', { class: 'btn', onclick: async () => { close(); startTrade(g, id); } }, '⇄ Trade'));
  for (const f of cardActions) { const el = f(g, id, l.username, close); if (el) actions.append(el); }
};

// ---------- trading
let openTrade: number | null = null;
async function startTrade(g: Game, other: string) {
  try { const id = await rpc<number>('trade_request', { p_to: other, p_room: store.room }); toast('Trade request sent!'); watchTrade(g, id); }
  catch (e) { toast(errMsg(e)); }
}

function watchTrade(g: Game, id: number) {
  if (openTrade === id) return;
  openTrade = id;
  let t: any = null; let mine: number[] = []; let myCoins = 0; let timer = 0; let closed = false;
  const me = store.me!.id;
  const body = h('div', { style: { width: 'min(760px, 90vw)' } });
  const ch = sb.channel(`trade:${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trades', filter: `id=eq.${id}` }, () => load()).subscribe();
  const close = modal(body, { onClose: async () => { closed = true; clearInterval(timer); sb.removeChannel(ch); openTrade = null; if (t && ['requested', 'open'].includes(t.status)) await rpc('trade_cancel', { p_trade: id }).catch(() => {}); } });
  const inv = () => store.refreshInventory();

  async function load() {
    if (closed) return;
    try { t = await rpc('get_trade', { p_trade: id }); } catch (e) { toast(errMsg(e)); return; }
    const amA = t.a === me;
    const myLocked = amA ? t.a_locked : t.b_locked, theirLocked = amA ? t.b_locked : t.a_locked;
    const myConf = amA ? t.a_confirmed : t.b_confirmed;
    const theirName = amA ? t.b_name : t.a_name;
    mine = t.items.filter((i: any) => i.from === me).map((i: any) => i.inv_id);
    myCoins = amA ? t.a_coins : t.b_coins;
    const side = (title: string, items: any[], coins: number, locked: boolean, isMine: boolean) => h('div', { class: 'panel', style: { flex: '1', borderColor: locked ? '#22C55E' : undefined, boxShadow: 'none', minWidth: '260px' } },
      h('div', { class: 'row' }, h('b', { class: 'h', style: { fontSize: '17px' } }, title), locked ? h('span', { class: 'pill', style: { background: '#22C55E', color: '#fff', borderColor: '#15803D', padding: '2px 8px', fontSize: '12px' } }, '🔒 Locked') : null),
      h('div', { class: 'grid', style: { margin: '8px 0' } }, ...items.map((i) => itemCard(i.item_id, i.rarity, { label: i.name.split(' ').slice(-1)[0], onclick: isMine && !locked && t.status === 'open' ? () => setOffer(mine.filter((x) => x !== i.inv_id), myCoins) : undefined })),
        isMine && !locked && t.status === 'open' ? h('div', { class: 'card', style: { borderStyle: 'dashed' }, onclick: pick }, h('div', { style: { fontSize: '30px', marginTop: '22px' } }, '+'), h('span', { class: 'r' }, 'Add')) : null),
      isMine && !locked && t.status === 'open'
        ? h('div', { class: 'row' }, '🪙', (() => { const inp = h('input', { class: 'field', type: 'number', min: 0, value: String(coins), style: { width: '120px', padding: '6px 10px' } }); inp.onchange = () => setOffer(mine, Math.max(0, Math.floor(Number(inp.value) || 0))); return inp; })())
        : h('div', { class: 'pill' }, `🪙 ${coins} coins`));
    const status: Record<string, string> = { requested: `Waiting for ${theirName} to accept…`, open: 'Add items, then both lock and confirm.', confirming: 'Both confirmed! Safety timer running…', completed: 'Trade complete! 🎉', cancelled: 'Trade cancelled.', declined: `${theirName} declined.`, failed: `Trade failed: ${t.fail_reason}`, expired: 'Trade expired.' };
    const btns = h('div', { class: 'row', style: { justifyContent: 'flex-end' } });
    if (t.status === 'open') {
      if (!myLocked) btns.append(h('button', { class: 'btn y', onclick: () => act('trade_lock') }, '🔒 Lock offer'));
      btns.append(h('button', { class: 'btn b', disabled: !(myLocked && theirLocked) || myConf, onclick: () => act('trade_confirm') }, myConf ? 'Waiting…' : 'Confirm'));
    }
    if (['requested', 'open'].includes(t.status)) btns.append(h('button', { class: 'btn', onclick: async () => { await act('trade_cancel'); } }, 'Cancel'));
    if (['completed', 'cancelled', 'declined', 'failed', 'expired'].includes(t.status)) btns.append(h('button', { class: 'btn y', onclick: () => close() }, 'Close'));
    const timerEl = h('span', { class: 'h', style: { fontSize: '20px' } });
    body.replaceChildren(h('h2', {}, `Trade with ${theirName}`), h('div', { class: 'hint' }, t.code),
      h('div', { class: 'row', style: { alignItems: 'stretch', margin: '10px 0' } },
        side('Your offer', t.items.filter((i: any) => i.from === me), myCoins, myLocked, true),
        side(`${theirName}'s offer`, t.items.filter((i: any) => i.from !== me), amA ? t.b_coins : t.a_coins, theirLocked, false)),
      h('div', { class: 'pill', style: { background: '#FFF4CC', borderColor: '#E2C766', color: '#8A5A00', boxShadow: 'none' } }, '⏱ ', status[t.status] ?? t.status, ' ', timerEl),
      h('p', { class: 'hint' }, 'Tip: staff will never ask you to trade first. Changing an offer unlocks both sides.'), btns);
    clearInterval(timer);
    if (t.status === 'confirming') {
      const tick = async () => {
        const left = Math.ceil((new Date(t.confirm_at).getTime() - Date.now()) / 1000);
        timerEl.textContent = left > 0 ? `${left}s` : '';
        if (left <= 0) { clearInterval(timer); try { const r = await rpc<string>('trade_finalize', { p_trade: id }); if (r !== 'completed') toast(r); } catch { /* the other side may have finished it */ } load(); }
      };
      timer = window.setInterval(tick, 500); tick();
    }
    if (t.status === 'completed') { await store.refreshMe(); await inv(); g.refreshMyLook(); }
  }
  async function act(fn: string) { try { await rpc(fn, { p_trade: id }); load(); } catch (e) { toast(errMsg(e)); } }
  async function setOffer(items: number[], coins: number) { try { await rpc('trade_set_offer', { p_trade: id, p_items: items, p_coins: coins }); load(); } catch (e) { toast(errMsg(e)); load(); } }
  async function pick() {
    const all = (await inv()).filter((i: InvItem) => i.tradable && !i.frozen && !mine.includes(i.inv_id));
    const c = modal(h('div', {}, h('h2', {}, 'Add an item'), all.length ? h('div', { class: 'grid', style: { width: 'min(520px, 80vw)' } },
      ...all.map((i) => itemCard(i.item_id, i.rarity, { onclick: () => { c(); setOffer([...mine, i.inv_id], myCoins); } }))) : h('p', { class: 'hint' }, 'You have no tradable items.')));
  }
  load();
}

// incoming trade requests
features.init.push((g: Game) => {
  const me = store.me!.id;
  sb.channel(`trades-in:${me}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trades', filter: `b=eq.${me}` }, async (p) => {
    const t: any = p.new; if (features.isBlocked?.(t.a)) return;
    const [l] = await RoomNet.looks([t.a]);
    const c = modal(h('div', { style: { textAlign: 'center', minWidth: '280px' } }, h('h2', {}, 'Trade request'), h('p', {}, `${l?.username ?? 'Someone'} wants to trade with you.`),
      h('div', { class: 'row', style: { justifyContent: 'center' } },
        h('button', { class: 'btn', onclick: async () => { c(); await rpc('trade_respond', { p_trade: t.id, p_accept: false }).catch(() => {}); } }, 'No thanks'),
        h('button', { class: 'btn y', onclick: async () => { c(); try { await rpc('trade_respond', { p_trade: t.id, p_accept: true }); watchTrade(g, t.id); } catch (e) { toast(errMsg(e)); } } }, 'Let\'s trade!'))));
  }).subscribe();
});
