// Phase 4 (player side): reporting, Help center with tickets, my reports, notifications.
import { features } from './features';
import type { Game } from './game';
import { cardActions } from './phase2';
import { h, modal, toast, errMsg } from './ui/dom';
import { rpc, sb } from './supabase';
import { store } from './state';
import { errlog, deviceInfo } from './errlog';

const REASONS: [string, string][] = [['bullying', '😠 Mean or bullying'], ['scam', '⇄ Unfair trade or scam'], ['spam', '📢 Spam'], ['name', '🏷 Bad name'],
  ['room', '🏠 Room or outfit'], ['cheating', '🎮 Cheating'], ['personal_info', '💬 Asking for personal info'], ['other', '… Something else']];

// ---------- report a player
cardActions.push((g: Game, id: string, name: string, close: () => void) => h('button', { class: 'btn r', onclick: () => { close(); openReport(g, id, name); } }, '⚑ Report'));

async function openReport(g: Game, id: string, name: string) {
  let reason = '';
  const picked = new Set<number>();
  let alsoBlock = false;
  const msgs = g.recent.filter((m) => m.user_id === id).slice(-8);
  const tradeId = await rpc<number | null>('get_recent_trade_with', { p_other: id }).catch(() => null);
  const body = h('div', { style: { width: 'min(760px, 90vw)' } });
  const close = modal(body);
  const draw = () => {
    const err = h('div', { class: 'err' });
    body.replaceChildren(h('h2', {}, `Report ${name}`),
      h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '18px' } },
        h('div', { style: { flex: '1', minWidth: '260px' } }, h('b', { class: 'h' }, 'What happened?'),
          h('div', { class: 'tabs', style: { marginTop: '8px' } }, ...REASONS.map(([k, l]) => h('button', { class: 'tab' + (k === reason ? ' on' : ''), onclick: () => { reason = k; draw(); } }, l))),
          tradeId ? h('div', { class: 'hint' }, `Your recent trade with ${name} will be attached.`) : null,
          h('textarea', { class: 'field', id: 'rdetails', rows: 2, placeholder: 'Tell us more (optional)', maxLength: 500, style: { resize: 'none', marginTop: '6px' } })),
        h('div', { style: { flex: '1', minWidth: '260px' } }, h('b', { class: 'h' }, 'Pick the messages'),
          h('div', { class: 'hint' }, `We save them for staff. ${name} won't know who reported.`),
          ...(msgs.length ? msgs.map((m) => h('label', { class: 'row', style: { gap: '8px', padding: '6px 8px', margin: '4px 0', borderRadius: '10px', background: picked.has(m.id) ? '#FFF4CC' : '#F1F6FB', fontWeight: '700', fontSize: '14px', cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: picked.has(m.id), onchange: (e: Event) => { (e.target as HTMLInputElement).checked ? picked.add(m.id) : picked.delete(m.id); draw(); } }), `${name}: ${m.body}`))
            : [h('p', { class: 'hint' }, 'No recent messages from this player here.')]),
          h('label', { class: 'row', style: { gap: '8px', fontWeight: '800', margin: '8px 0' } }, h('input', { type: 'checkbox', checked: alsoBlock, onchange: (e: Event) => { alsoBlock = (e.target as HTMLInputElement).checked; } }), `Also block ${name}`))),
      err,
      h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn', onclick: () => close() }, 'Cancel'),
        h('button', { class: 'btn y', onclick: async () => {
          if (!reason) { err.textContent = 'Pick what happened first.'; return; }
          try {
            const code = await rpc<string>('create_report', { p_reported: id, p_category: reason, p_details: (document.getElementById('rdetails') as HTMLTextAreaElement)?.value ?? '',
              p_message_ids: [...picked], p_trade_id: reason === 'scam' ? tradeId : null, p_room: store.room });
            if (alsoBlock) { await rpc('block_user', { p_id: id }).catch(() => {}); g.scene.removePip(id); }
            body.replaceChildren(h('div', { style: { textAlign: 'center' } }, h('div', { style: { fontSize: '48px' } }, '❄️'), h('h2', {}, 'Thanks for telling us!'),
              h('p', { class: 'hint' }, `A staff member will look at report ${code}. You'll get a notice when it's handled.`),
              h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', onclick: () => { close(); openHelp('reports'); } }, 'My reports'), h('button', { class: 'btn y', onclick: () => close() }, 'Back to playing'))));
          } catch (e) { err.textContent = errMsg(e); }
        } }, '⚑ Send report')));
  };
  draw();
}

// ---------- Help center
const CATS: [string, string][] = [['account_access', "Can't log in"], ['account_security', 'Account security'], ['trading', 'Trading problem'], ['missing_items', 'Missing items'],
  ['missing_currency', 'Missing coins'], ['appeal', 'Appeal a moderation action'], ['bug', 'Bug report'], ['technical', 'Technical issue'], ['player_report', 'Report a player'], ['other', 'Something else']];
const STATUS: Record<string, [string, string, string]> = {
  new: ['Waiting for staff', '#1D4ED8', '#E3EEFF'], open: ['Waiting for staff', '#1D4ED8', '#E3EEFF'], waiting_staff: ['Waiting for staff', '#1D4ED8', '#E3EEFF'], escalated: ['With a specialist', '#6E3FD1', '#F1EBFF'],
  waiting_player: ['Waiting on you', '#B45309', '#FFF1D6'], resolved: ['Resolved', '#15803D', '#DCFCE7'], closed: ['Closed', '#5B7290', '#EEF1F6'],
  reviewing: ['Being reviewed', '#1D4ED8', '#E3EEFF'], action_taken: ['Action taken ✓', '#15803D', '#DCFCE7'], no_rule_broken: ['Reviewed · no rule broken', '#5B7290', '#EEF1F6'] };
const chip = (s: string) => { const [l, fg, bg] = STATUS[s] ?? [s, '#5B7290', '#EEF1F6']; return h('span', { class: 'pill', style: { color: fg, background: bg, borderColor: fg, padding: '2px 10px', fontSize: '12px', boxShadow: 'none' } }, l); };

features.bottomButtons.push(() => h('button', { class: 'btn iconbtn', 'aria-label': 'Help', onclick: () => openHelp() }, '🛟'));

async function openHelp(tab = 'tickets', openId?: number) {
  const body = h('div', { style: { width: 'min(820px, 92vw)', minHeight: '300px' } });
  modal(body);
  const draw = async () => {
    const tabs = h('div', { class: 'tabs' }, ...[['tickets', 'My tickets'], ['new', '＋ New ticket'], ['bug', '🐞 Report a bug'], ['reports', 'My reports'], ['actions', 'My actions & appeals'], ['rules', 'Rules']].map(([k, l]) => h('button', { class: 'tab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; openId = undefined; draw(); } }, l)));
    body.replaceChildren(h('h2', {}, 'Help center'), tabs, h('div', { class: 'hint' }, 'Loading…'));
    let content: HTMLElement;
    try {
      if (tab === 'tickets' && openId) content = await ticketView(openId, () => draw());
      else if (tab === 'tickets') {
        const list = await rpc<any[]>('get_my_tickets');
        content = list.length ? h('div', {}, ...list.map((t) => h('div', { class: 'row', style: { justifyContent: 'space-between', padding: '10px 12px', margin: '6px 0', borderRadius: '12px', background: '#F1F6FB', cursor: 'pointer' }, onclick: () => { openId = t.id; draw(); } },
          h('span', {}, h('span', { class: 'hint' }, t.code + ' · '), h('b', {}, t.subject)), chip(t.status)))) : h('p', { class: 'hint' }, 'No tickets yet. Tap "New ticket" if you need help.');
      } else if (tab === 'new' || tab === 'bug') { content = newTicket((id) => { tab = 'tickets'; openId = id; draw(); }); if (tab === 'bug') { const sel = content.querySelector('select') as HTMLSelectElement; sel.value = 'bug'; sel.dispatchEvent(new Event('change')); } }
      else if (tab === 'actions') content = await actionsView(() => draw());
      else if (tab === 'reports') {
        const list = await rpc<any[]>('get_my_reports');
        content = h('div', {}, ...(list.length ? list.map((r) => h('div', { class: 'row', style: { justifyContent: 'space-between', padding: '10px 12px', margin: '6px 0', borderRadius: '12px', background: '#F1F6FB' } },
          h('span', {}, h('b', {}, r.code), ` · ${r.category.replace('_', ' ')} · ${r.reported}`), chip(r.status))) : [h('p', { class: 'hint' }, 'You have not reported anyone.')]),
          h('p', { class: 'hint' }, "To keep everyone's privacy, we don't share what action was taken."));
      } else content = h('div', { style: { lineHeight: '1.7', fontWeight: '700' } }, h('ol', {},
        h('li', {}, 'Be kind. No bullying, threats or mean words.'), h('li', {}, 'Keep personal info private — never share your address, phone, email or passwords.'),
        h('li', {}, 'No spam or links.'), h('li', {}, 'Trade fairly. Staff will never ask you to trade first or give them items.'), h('li', {}, 'Names, rooms and outfits must be friendly.'), h('li', {}, 'Play fair: no cheats or exploits.')),
        h('p', { class: 'hint' }, 'Staff Pips wear a ⭐ badge. If someone breaks a rule, tap their Pip and choose Report.'));
    } catch (e) { content = h('p', { class: 'err' }, errMsg(e)); }
    body.replaceChildren(h('h2', {}, 'Help center'), tabs, content);
  };
  draw();
}

function newTicket(done: (id: number) => void) {
  const cat = h('select', { class: 'field' }, ...CATS.map(([k, l]) => h('option', { value: k }, l)));
  const subject = h('input', { class: 'field', placeholder: 'Short summary', maxLength: 100 });
  const text = h('textarea', { class: 'field', rows: 4, placeholder: 'Describe what happened. Include times and names if you can.', maxLength: 4000, style: { resize: 'vertical' } });
  const refs = h('input', { class: 'field', placeholder: 'Trade, report or item ID (optional) e.g. TR-58213' });
  const err = h('div', { class: 'err' });
  const attach = h('input', { type: 'checkbox', checked: true });
  const logRow = h('label', { class: 'row hint', style: { gap: '8px', display: 'none' } }, attach, `Attach my error log (${errlog.length} entries) and device info — helps us fix bugs faster`);
  const showLog = () => { logRow.style.display = ['bug', 'technical'].includes(cat.value) ? '' : 'none'; };
  cat.addEventListener('change', showLog);
  return h('div', { class: 'form', style: { width: '100%' } }, cat, subject, text, refs, logRow, err,
    h('div', {}, h('button', { class: 'btn y', onclick: async () => {
      if (subject.value.trim().length < 3 || !text.value.trim()) { err.textContent = 'Add a summary and a description.'; return; }
      const r = refs.value.trim().toUpperCase();
      try {
        const code = await rpc<string>('create_ticket', { p_category: cat.value, p_subject: subject.value, p_body: text.value,
          p_trade: r.startsWith('TR-') ? r : null, p_report: r.startsWith('R-') ? r : null, p_item: r.startsWith('IT-') ? r : null,
          p_log: ['bug', 'technical'].includes(cat.value) && attach.checked ? errlog.slice(-60) : null, p_device: ['bug', 'technical'].includes(cat.value) && attach.checked ? deviceInfo(store.room) : null });
        toast(`Ticket ${code} sent!`);
        const list = await rpc<any[]>('get_my_tickets'); done(list.find((t) => t.code === code)?.id);
      } catch (e) { err.textContent = errMsg(e); }
    } }, 'Send ticket')));
}

async function ticketView(id: number, back: () => void) {
  const t = await rpc<any>('get_my_ticket', { p_id: id });
  const reply = h('input', { class: 'field', placeholder: 'Write a reply…', maxLength: 4000 });
  const send = async () => { if (!reply.value.trim()) return; try { await rpc('reply_my_ticket', { p_id: id, p_body: reply.value }); back(); } catch (e) { toast(errMsg(e)); } };
  reply.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  return h('div', {},
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('div', {}, h('b', { class: 'h', style: { fontSize: '18px' } }, t.subject), h('div', { class: 'hint' }, `${t.code} · ${CATS.find((c) => c[0] === t.category)?.[1] ?? t.category}`)), chip(t.status)),
    h('div', { style: { maxHeight: '40vh', overflow: 'auto', margin: '10px 0' } }, ...t.messages.map((m: any) => h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: m.mine ? 'flex-end' : 'flex-start', margin: '6px 0' } },
      h('span', { class: 'hint', style: { fontSize: '11px' } }, `${m.name} · ${new Date(m.at).toLocaleString()}`),
      h('div', { style: { maxWidth: '75%', padding: '8px 12px', borderRadius: '14px', fontWeight: '700', background: m.mine ? '#3B82F6' : '#fff', color: m.mine ? '#fff' : '#1E3A5F', border: m.mine ? '0' : '2px solid #D6E4F0', whiteSpace: 'pre-wrap' } }, m.body)))),
    t.status !== 'closed' ? h('div', { class: 'row' }, reply, h('button', { class: 'btn y', onclick: send }, 'Send')) : h('p', { class: 'hint' }, 'This ticket is closed.'),
    h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn', onclick: () => { (back as any)(); } }, '← All tickets'),
      t.status === 'resolved' ? h('span', { class: 'row', style: { gap: '4px' } }, h('span', { class: 'hint' }, 'Rate our help & close:'),
        ...[1, 2, 3, 4, 5].map((n) => h('button', { class: 'btn', style: { padding: '4px 8px' }, title: `${n} star${n > 1 ? 's' : ''}`, onclick: async () => { await rpc('close_my_ticket', { p_id: id, p_rating: n }); toast('Thanks for the feedback!'); back(); } }, '⭐' + n))) : null));
}

// ---------- notifications
features.topButtons.push((g: Game) => {
  const dot = h('span', { style: { position: 'absolute', top: '-4px', right: '-4px', width: '14px', height: '14px', borderRadius: '50%', background: '#E5484D', border: '2px solid #fff', display: 'none' } });
  const b = h('button', { class: 'btn iconbtn', 'aria-label': 'Notifications', style: { position: 'relative' } }, '🔔', dot);
  const refresh = async () => { try { const n = await rpc<any[]>('get_notifications'); dot.style.display = n.some((x) => !x.read) ? '' : 'none'; return n; } catch { return []; } };
  b.onclick = async () => {
    const n = await refresh();
    rpc('mark_notifications_read').then(() => (dot.style.display = 'none')).catch(() => {});
    modal(h('div', { style: { width: 'min(460px, 88vw)' } }, h('h2', {}, 'Notifications'), ...(n.length ? n.map((x) => h('div', { style: { padding: '8px 10px', margin: '6px 0', borderRadius: '12px', background: x.read ? '#F1F6FB' : '#FFF4CC' } },
      h('b', {}, x.title), h('div', { style: { fontWeight: '700', fontSize: '14px' } }, x.body), h('div', { class: 'hint', style: { fontSize: '11px' } }, new Date(x.created_at).toLocaleString()))) : [h('p', { class: 'hint' }, 'Nothing yet.')])));
  };
  features.init.push(() => {
    refresh();
    sb.channel(`notif:${store.me!.id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${store.me!.id}` }, async (p: any) => {
      dot.style.display = ''; toast(`🔔 ${p.new.title}`, 4000);
      if (p.new.kind === 'moderation') { const me = await store.refreshMe(); if (me.restrictions.some((r) => r.kind === 'suspend')) location.reload(); }
    }).subscribe();
  });
  return b;
});

async function actionsView(redraw: () => void) {
  const list = await rpc<any[]>('get_my_actions');
  if (!list.length) return h('p', { class: 'hint' }, 'You have no warnings or restrictions. Keep being awesome! ⭐');
  const name: Record<string, string> = { warn: 'Warning', chat_restrict: 'Chat paused', trade_restrict: 'Trading paused', room_restrict: 'Rooms paused', suspend: 'Suspension', perm_suspend: 'Permanent suspension', remove_content: 'Message removed' };
  return h('div', {}, ...list.map((a) => h('div', { style: { padding: '10px 12px', margin: '6px 0', borderRadius: '12px', background: '#F1F6FB' } },
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, `${name[a.kind] ?? a.kind} · ${a.code}`), a.reversed ? chip('closed') : a.appeal ? chip(a.appeal.status === 'pending' ? 'reviewing' : a.appeal.status === 'reversed' ? 'action_taken' : 'waiting_player') : null),
    h('div', { style: { fontWeight: '700', fontSize: '14px' } }, `${a.policy ? a.policy + ': ' : ''}${a.reason}${a.hours ? ` (${a.hours}h)` : ''}`),
    h('div', { class: 'hint', style: { fontSize: '12px' } }, new Date(a.at).toLocaleString()),
    a.appeal ? h('div', { class: 'hint' }, `Appeal ${a.appeal.code}: ${a.appeal.status.replace('_', ' ')}${a.appeal.note ? ' — ' + a.appeal.note : ''}`)
      : a.reversed ? null : h('button', { class: 'btn', style: { marginTop: '6px', padding: '4px 12px' }, onclick: () => appeal(a.code, redraw) }, 'Appeal this'))));
}
function appeal(code: string, redraw: () => void) {
  const t = h('textarea', { class: 'field', rows: 4, maxLength: 2000, placeholder: 'Explain politely why you think this was a mistake (at least 10 characters).' });
  const err = h('div', { class: 'err' });
  const close = modal(h('div', { style: { width: 'min(460px, 86vw)' } }, h('h2', {}, `Appeal ${code}`), h('p', { class: 'hint' }, 'A different staff member will review it. You can appeal each action once.'), t, err,
    h('button', { class: 'btn y', style: { marginTop: '8px' }, onclick: async () => { try { const c = await rpc<string>('create_appeal', { p_action_code: code, p_body: t.value }); toast(`Appeal ${c} sent`); close(); redraw(); } catch (e) { err.textContent = errMsg(e); } } }, 'Send appeal')));
}
