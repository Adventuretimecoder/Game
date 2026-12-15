/* Snowfall Staff Control Panel — static site for InfinityFree.
   All data and permissions come from Supabase RPC functions that check the signed-in staff member's role. */
(function () {
  'use strict';
  const sb = window.supabase.createClient(window.SNOWFALL.url, window.SNOWFALL.key);
  const root = document.getElementById('root');
  let ME = null; // staff_me()

  // ---------- tiny DOM helper (text is always set as text, never HTML)
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }
  const can = (p) => !!ME && ME.perms.includes(p);
  const fmt = (t) => t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
  const tag = (text, cls) => h('span', { class: 'tag ' + cls }, text);
  const SEV = { urgent: 't-red', high: 't-red', medium: 't-yel', low: 't-gry' };
  const ST = { new: 't-blu', open: 't-blu', investigating: 't-pur', awaiting_info: 't-yel', escalated: 't-red', resolved: 't-grn', dismissed: 't-gry',
    waiting_player: 't-yel', waiting_staff: 't-blu', closed: 't-gry', completed: 't-grn', cancelled: 't-gry', failed: 't-red', declined: 't-gry', expired: 't-gry', requested: 't-blu', confirming: 't-yel' };
  const PRI = { urgent: 't-red', high: 't-yel', normal: 't-blu', low: 't-gry' };
  const st = (s) => tag(String(s).replace(/_/g, ' '), ST[s] || 't-gry');
  const btn = (label, onclick, cls = '') => h('span', { class: 'btn ' + cls, role: 'button', tabindex: 0, onclick }, label);
  const box = (title, ...body) => h('div', { class: 'box' }, h('div', { class: 'bt' }, title), h('div', { class: 'bb' }, ...body));
  const table = (heads, rows) => h('table', {}, h('tr', {}, heads.map((x) => h('th', {}, x))), rows);
  const go = (hash) => { location.hash = hash; };

  async function rpc(fn, args) {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw new Error(error.message);
    return data;
  }
  function toast(msg, err) { const t = h('div', { class: 'toast' + (err ? ' err' : '') }, msg); document.body.append(t); setTimeout(() => t.remove(), err ? 5000 : 2600); }
  async function run(fn, okMsg) { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message, true); throw e; } }

  /** Dialog asking for fields. fields: [{name,label,type:'text'|'textarea'|'select'|'number',options,required,value}] */
  function ask(title, fields, okLabel = 'Confirm', danger = false) {
    return new Promise((resolve) => {
      const inputs = {};
      const err = h('div', { style: 'color:#A3261C;font-weight:bold;min-height:14px' });
      const body = fields.map((f) => {
        let inp;
        if (f.type === 'textarea') inp = h('textarea', { rows: 3 });
        else if (f.type === 'select') inp = h('select', {}, f.options.map(([v, l]) => h('option', { value: v }, l)));
        else inp = h('input', { type: f.type || 'text' });
        if (f.value != null) inp.value = f.value;
        inputs[f.name] = inp;
        return h('div', { style: 'margin-bottom:6px' }, h('div', { class: 'small mute', style: 'margin-bottom:2px' }, f.label + (f.required ? ' *' : '')), inp);
      });
      const close = (v) => { d.remove(); resolve(v); };
      const d = h('div', { class: 'dlg', onclick: (e) => { if (e.target === d) close(null); } }, h('div', { class: 'box' }, h('div', { class: 'bt' }, title), h('div', { class: 'bb' }, body, err,
        h('div', { class: 'row2', style: 'justify-content:flex-end' }, btn('Cancel', () => close(null)), btn(okLabel, () => {
          const out = {};
          for (const f of fields) { out[f.name] = inputs[f.name].value.trim(); if (f.required && !out[f.name]) { err.textContent = `${f.label} is required.`; return; } }
          close(out);
        }, danger ? 'dan' : 'pri')))));
      document.body.append(d);
      setTimeout(() => d.querySelector('input,textarea,select')?.focus(), 30);
    });
  }

  // ---------- layout
  const TABS = [['dashboard', 'Dashboard', null], ['tickets', 'Tickets', 'tickets.view'], ['reports', 'Reports', 'reports.view'], ['alerts', 'Trade alerts', 'trades.view'],
    ['users', 'Users', 'users.view'], ['audit', 'Audit log', 'audit.view'], ['roles', 'Roles', null]];
  let counts = {};
  function layout(active, left, main) {
    const n = { tickets: counts.tickets_open, reports: counts.reports_open, alerts: counts.alerts_open };
    root.replaceChildren(
      h('div', { class: 'hdr' }, h('div', { class: 'logo' }, '✳ Snowfall', h('small', {}, 'Staff Control Panel')),
        h('div', { class: 'who' }, 'Logged in as ', h('b', {}, `${ME.display_name} (${ME.role_name})`), ' · ', h('a', { onclick: async () => { await sb.auth.signOut(); location.reload(); } }, 'Log out'))),
      h('div', { class: 'tabsbar' }, TABS.filter(([, , p]) => !p || can(p)).map(([k, l]) => h('div', { class: 'tb' + (k === active ? ' on' : ''), onclick: () => go('#/' + k) }, l, n[k] ? h('span', { class: 'n' }, n[k]) : null))),
      h('div', { class: 'wrap' }, h('div', { class: 'left' }, searchBox(), left || null), h('div', { class: 'main' }, main, h('div', { class: 'foot' }, 'Snowfall Staff Panel · every action is logged to the audit log'))));
  }
  function searchBox() {
    const inp = h('input', { class: 'inp', placeholder: 'Player, T-, R-, TR-, IT- …', style: 'width:100%;color:#1C2B3D' });
    const goSearch = () => inp.value.trim() && go('#/search/' + encodeURIComponent(inp.value.trim()));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') goSearch(); });
    return box('🔍 Quick search', inp, h('div', { style: 'margin-top:6px;text-align:right' }, btn('Go', goSearch)));
  }
  const menu = (title, items, active) => h('div', { class: 'box' }, h('div', { class: 'bt' }, title), h('div', { class: 'menu' }, items.map(([k, l, c, hash]) => h('div', { class: k === active ? 'on' : '', style: 'cursor:pointer', onclick: () => go(hash) }, l, c ? h('span', { class: 'n' }, c) : null))));
  const page = (crumbs, title, ...extra) => [h('div', { class: 'crumbs' }, crumbs), h('div', { class: 'pagehead' }, h('h1', {}, title), ...extra)];
  const loading = () => h('div', { class: 'mute' }, 'Loading…');

  // ---------- pages
  async function dashboard() {
    const d = await rpc('staff_dashboard'); counts = d;
    const k = (label, v, sub, red) => h('div', { class: 'box kpi' + (red ? ' red' : '') }, h('div', { class: 'bb' }, h('span', { class: 'mute small' }, label), h('b', {}, v ?? '—'), h('span', { class: 'small mute' }, sub)));
    layout('dashboard', null, [
      ...page('Home', 'Dashboard'),
      h('div', { class: 'kpis' }, k('Open tickets', d.tickets_open, `${d.tickets_unassigned} unassigned · ${d.tickets_mine} mine`), k('Urgent tickets', d.tickets_urgent, 'high + urgent', d.tickets_urgent > 0),
        k('Open reports', d.reports_open, `${d.reports_unassigned} unassigned`), k('Urgent / overdue reports', `${d.reports_urgent} / ${d.reports_overdue}`, 'severity high+ / past due', d.reports_overdue > 0), k('Trade alerts', d.alerts_open, 'waiting for review', d.alerts_open > 0)),
      h('div', { class: 'kpis' }, k('Players', d.players_total, `${d.players_active_24h} active in 24h`), k('Active restrictions', d.active_restrictions, 'chat, trade, suspend'),
        k('Avg report time', d.avg_report_hours_7d != null ? d.avg_report_hours_7d + 'h' : '—', 'last 7 days'), k('Avg first reply', d.avg_first_response_hours_7d != null ? d.avg_first_response_hours_7d + 'h' : '—', 'tickets, last 7 days'), k('Auto-filter blocks', d.auto_filter_today, 'today')),
      box('👥 Recent staff activity', d.staff_activity.length ? table(['When', 'Staff', 'Action', 'Target'], d.staff_activity.map((a) => h('tr', {}, h('td', {}, fmt(a.created_at)), h('td', {}, a.who), h('td', {}, a.action), h('td', {}, a.target_ref || '—')))) : h('div', { class: 'mute' }, 'No staff actions yet.'))]);
  }

  // ----- tickets
  const TVIEWS = [['mine', 'My tickets'], ['unassigned', 'Unassigned'], ['urgent', 'Urgent'], ['waiting_staff', 'Waiting for staff'], ['waiting_player', 'Waiting on player'], ['escalated', 'Escalated'], ['closed', 'Recently closed'], ['all', 'All open']];
  const ticketMenu = (active) => menu('✉ Tickets', TVIEWS.map(([k, l]) => [k, l, null, '#/tickets/' + k]), active);
  async function tickets(view = 'mine') {
    layout('tickets', ticketMenu(view), loading());
    const list = await rpc('staff_tickets', { p_view: view });
    layout('tickets', ticketMenu(view), [...page([h('a', { onclick: () => go('#/tickets') }, 'Tickets'), ' » ', TVIEWS.find((v) => v[0] === view)?.[1]], 'Tickets'),
      box('📥 Queue', list.length ? table(['ID', 'Subject', 'Player', 'Category', 'Priority', 'Status', 'Assigned', 'Updated'], list.map((t) => h('tr', { style: 'cursor:pointer', onclick: () => go('#/ticket/' + t.id) },
        h('td', {}, h('a', {}, t.code)), h('td', {}, t.subject), h('td', {}, t.player), h('td', {}, t.category.replace(/_/g, ' ')), h('td', {}, tag(t.priority, PRI[t.priority])), h('td', {}, st(t.status)), h('td', {}, t.assigned === 'System' ? '—' : t.assigned), h('td', {}, fmt(t.updated_at)))))
        : h('div', { class: 'mute' }, 'Nothing in this queue. 🎉'))]);
  }

  async function ticket(id) {
    layout('tickets', ticketMenu(''), loading());
    const t = await rpc('staff_ticket', { p_id: Number(id) });
    const roster = await rpc('staff_roster');
    const result = h('div');
    const show = (title, node, err) => { result.replaceChildren(h('div', { class: 'box' }, h('div', { class: 'bt', style: err ? '' : 'background:linear-gradient(#F4FBF2,#D3EDCC);color:#2C6E24' }, (err ? '✖ ' : '✔ ') + title), h('div', { class: 'bb' }, node))); };
    const qa = async (title, fn, render) => { try { const r = await fn(); show(title, render ? render(r) : h('div', {}, String(r ?? 'Done'))); } catch (e) { show(title, h('div', {}, e.message), true); } };
    const uid = t.user_id, tid = t.id;
    const reasonQ = (title, extra = [], danger) => ask(title, [...extra, { name: 'reason', label: 'Reason (saved to the audit log)', type: 'textarea', required: true }], 'Confirm', danger);
    const invTable = (rows) => rows.length ? table(['Item', 'Rarity', 'ID', 'Status', ''], rows.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, i.rarity), h('td', {}, h('a', { onclick: () => histQA(i.inv_id) }, 'IT-' + i.inv_id)), h('td', {}, i.frozen ? tag('frozen', 't-blu') : '—'),
      h('td', {}, can('items.freeze') ? btn(i.frozen ? 'Unfreeze' : 'Freeze', () => freezeQA(i.inv_id, !i.frozen)) : null)))) : h('div', { class: 'mute' }, 'Empty.');
    const histQA = (inv) => qa(`Ownership history · IT-${inv}`, () => rpc('staff_item_history', { p_inv: inv, p_ticket: tid }), (r) => h('div', {},
      h('div', { class: 'small' }, `${r.item?.name} · owned by ${r.item?.owner} · ${r.item?.frozen ? 'FROZEN' : 'not frozen'}`),
      table(['When', 'From', 'To', 'Why', 'Ref'], r.history.map((x) => h('tr', {}, h('td', {}, fmt(x.at)), h('td', {}, x.from || '—'), h('td', {}, x.to || '—'), h('td', {}, x.reason + (x.staff !== 'System' ? ` (${x.staff})` : '')), h('td', {}, x.ref || '—'))))));
    const freezeQA = async (inv, freeze) => { const a = await reasonQ(`${freeze ? 'Freeze' : 'Unfreeze'} IT-${inv}`); if (a) qa(`${freeze ? 'Froze' : 'Unfroze'} IT-${inv}`, () => rpc('staff_freeze_item', { p_inv: inv, p_freeze: freeze, p_reason: a.reason, p_ticket: tid }).then(() => 'Done. The player can no longer trade or move this item.')); };
    const tradeView = (r) => h('div', {}, h('div', { class: 'small' }, `${r.code} · ${r.a_name} ⇄ ${r.b_name} · `, st(r.status), ` · ${fmt(r.completed_at || r.created_at)}`),
      table(['From', 'Item', 'Now owned by', ''], r.items.map((i) => h('tr', {}, h('td', {}, i.from === r.a ? r.a_name : r.b_name), h('td', {}, `${i.name} (${i.rarity})`), h('td', {}, i.now_owner + (i.frozen ? ' ❄' : '')), h('td', {}, h('a', { onclick: () => histQA(i.inv_id) }, 'IT-' + i.inv_id))))),
      h('div', { class: 'small', style: 'margin-top:4px' }, `Coins: ${r.a_name} gave ${r.a_coins} · ${r.b_name} gave ${r.b_coins}`),
      table(['Time', 'Event', 'By'], r.events.map((e) => h('tr', {}, h('td', {}, new Date(e.at).toLocaleTimeString()), h('td', {}, e.event), h('td', {}, e.user || '—')))),
      can('trades.reverse') && r.status === 'completed' ? h('div', { style: 'margin-top:6px' }, btn('Reverse this trade 🔑', async () => { const a = await reasonQ(`Reverse ${r.code}`, [], true); if (a) qa('Trade reversal', () => rpc('staff_reverse_trade', { p_code: r.code, p_reason: a.reason, p_ticket: tid })); }, 'dan')) : null);

    const groups = [
      ['ACCOUNT', [[can('users.view'), 'Mod profile', () => go('#/user/' + uid)],
        [can('account.security'), 'Security history', () => qa('Security history', () => rpc('staff_security_history', { p_user: uid, p_ticket: tid }), (r) => h('div', {}, h('div', { class: 'small' }, `Email confirmed: ${r.email_confirmed ? 'yes' : 'no'} · last sign-in ${fmt(r.last_sign_in)}`), table(['When', 'Event'], r.events.map((e) => h('tr', {}, h('td', {}, fmt(e.at)), h('td', {}, e.action))))))],
        [can('account.security'), 'Send password reset 🔑', async () => { const a = await reasonQ('Send password reset email'); if (a) qa('Password reset', async () => { const email = await rpc('staff_email_for_reset', { p_user: uid, p_reason: a.reason, p_ticket: tid }); const { error } = await sb.auth.resetPasswordForEmail(email); if (error) throw error; return 'Reset email sent to the player\'s address on file.'; }); }],
        [can('account.security'), 'Revoke sessions 🔑', async () => { const a = await reasonQ('Sign the player out everywhere', [], true); if (a) qa('Sessions revoked', () => rpc('staff_revoke_sessions', { p_user: uid, p_reason: a.reason, p_ticket: tid }).then(() => 'All sessions ended. The player must log in again.')); }]]],
      ['INVENTORY', [[can('users.view'), 'Inspect inventory', () => qa(`Inventory of ${t.player}`, () => rpc('staff_inventory', { p_user: uid, p_ticket: tid }), invTable)],
        [can('users.view'), 'Find missing item', async () => { const a = await ask('Find an item this player has owned', [{ name: 'q', label: 'Item name, e.g. crown', required: true }], 'Search'); if (a) qa(`Items matching "${a.q}"`, () => rpc('staff_find_item', { p_user: uid, p_query: a.q, p_ticket: tid }), (rows) => rows.length ? table(['Item', 'ID', 'Owner now', ''], rows.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, h('a', { onclick: () => histQA(i.inv_id) }, 'IT-' + i.inv_id)), h('td', {}, i.now_owner + (i.still_theirs ? ' (still theirs)' : '') + (i.frozen ? ' ❄' : '')), h('td', {}, h('a', { onclick: () => histQA(i.inv_id) }, 'history'))))) : h('div', { class: 'mute' }, 'This player never owned a matching item.')); }],
        [can('users.view'), 'Ownership history', async () => { const a = await ask('Ownership history', [{ name: 'id', label: 'Item ID (IT-…)', required: true, value: t.item_ref || '' }], 'Look up'); if (a) histQA(Number(a.id.replace(/\D/g, ''))); }]]],
      ['TRADING', [[can('trades.view') && t.trade_ref, `Open ${t.trade_ref}`, () => qa(`Trade ${t.trade_ref}`, () => rpc('staff_trade', { p_code: t.trade_ref, p_ticket: tid }), tradeView)],
        [can('trades.view'), 'Open a trade…', async () => { const a = await ask('Open trade', [{ name: 'code', label: 'Trade ID (TR-…)', required: true }], 'Open'); if (a) qa(`Trade ${a.code}`, () => rpc('staff_trade', { p_code: a.code, p_ticket: tid }), tradeView); }],
        [can('trades.view'), 'Trade history', () => qa(`Trades of ${t.player}`, () => rpc('staff_user_trades', { p_user: uid }), (rows) => rows.length ? table(['Trade', 'With', 'Gave', 'Got', 'Status', 'When'], rows.map((x) => h('tr', {}, h('td', {}, h('a', { onclick: () => qa(`Trade ${x.code}`, () => rpc('staff_trade', { p_code: x.code, p_ticket: tid }), tradeView) }, x.code)), h('td', {}, x.with), h('td', {}, x.gave), h('td', {}, x.got), h('td', {}, st(x.status)), h('td', {}, fmt(x.at))))) : h('div', { class: 'mute' }, 'No trades.'))]]],
      ['MODERATION', [[can('reports.view') && t.report_ref, `Open ${t.report_ref}`, async () => { const r = await run(() => rpc('staff_search', { p_q: t.report_ref })); const x = r.find((y) => y.type === 'report'); if (x) go('#/report/' + x.id); else toast('Report not found', true); }],
        [can('users.view'), 'Previous restrictions', () => go('#/user/' + uid)],
        [true, 'Escalate', async () => { await run(() => rpc('staff_ticket_update', { p_id: tid, p_status: 'escalated', p_priority: 'high', p_assign: t.assigned_to, p_tags: null }), 'Escalated'); route(); }],
        [can('users.view'), 'Add account note', async () => { const a = await ask('Account note (staff only)', [{ name: 'body', label: 'Note', type: 'textarea', required: true }], 'Save'); if (a) qa('Note saved', () => rpc('staff_note', { p_user: uid, p_body: a.body, p_ticket: tid }).then(() => 'Saved to the player\'s account notes.')); }]]],
      ['COMMUNICATION', [[can('tickets.reply'), 'Request evidence', () => { replyBox.value = 'Thanks for the details! Could you send a screenshot or tell us roughly what time it happened and who else was there?'; replyBox.focus(); }],
        [can('tickets.reply'), 'Send notification', async () => { const a = await ask('In-game notification', [{ name: 'title', label: 'Title', required: true }, { name: 'body', label: 'Message', type: 'textarea', required: true }], 'Send'); if (a) qa('Notification sent', () => rpc('staff_notify', { p_user: uid, p_title: a.title, p_body: a.body, p_ticket: tid }).then(() => 'The player will see it in 🔔.')); }],
        [can('economy.adjust'), 'Adjust coins 🔑', async () => { const a = await ask('Adjust Snow Coins', [{ name: 'delta', label: 'Amount (use - to remove)', type: 'number', required: true }, { name: 'reason', label: 'Reason', type: 'textarea', required: true }]); if (a) qa('Coins adjusted', () => rpc('staff_adjust_coins', { p_user: uid, p_delta: Number(a.delta), p_reason: a.reason, p_ticket: tid }).then((b) => `New balance: ${b}`)); }],
        [can('tickets.reply'), 'Resolve ticket', async () => { const a = await ask('Resolve ticket', [{ name: 'body', label: 'Resolution message to the player', type: 'textarea', required: true }], 'Resolve'); if (a) { await run(() => rpc('staff_ticket_reply', { p_id: tid, p_body: a.body, p_internal: false, p_status: 'resolved' }), 'Resolved'); route(); } }]]]];

    const replyBox = h('textarea', { class: 'inp', rows: 4, style: 'width:100%;color:#1C2B3D' });
    let internal = false;
    const subt = h('div', { class: 'subtabs' });
    const drawSub = () => subt.replaceChildren(h('span', { class: internal ? '' : 'on', style: 'cursor:pointer', onclick: () => { internal = false; drawSub(); } }, 'Reply to player'), h('span', { class: internal ? 'on' : '', style: 'cursor:pointer', onclick: () => { internal = true; drawSub(); } }, 'Internal note'));
    drawSub();
    const statusSel = h('select', { class: 'fieldx', style: 'width:auto' }, [['', '(keep / waiting on player)'], ['waiting_player', 'Waiting on player'], ['waiting_staff', 'Waiting for staff'], ['escalated', 'Escalated'], ['resolved', 'Resolved'], ['closed', 'Closed']].map(([v, l]) => h('option', { value: v }, l)));
    const assignSel = h('select', { class: 'fieldx', style: 'width:auto' }, h('option', { value: '' }, '— unassigned —'), roster.staff.filter((s) => s.active).map((s) => h('option', { value: s.user_id, selected: s.user_id === t.assigned_to }, s.name)));
    const priSel = h('select', { class: 'fieldx', style: 'width:auto' }, ['low', 'normal', 'high', 'urgent'].map((p) => h('option', { value: p, selected: p === t.priority }, p)));
    const saveMeta = async () => { await run(() => rpc('staff_ticket_update', { p_id: tid, p_status: null, p_priority: priSel.value, p_assign: assignSel.value || null, p_tags: null }), 'Saved'); route(); };

    layout('tickets', ticketMenu(''), [
      ...page([h('a', { onclick: () => go('#/tickets') }, 'Tickets'), ' » ', t.code], `${t.code}: ${t.subject}`, tag(t.priority.toUpperCase(), PRI[t.priority]), st(t.status),
        h('span', { style: 'margin-left:auto', class: 'mute' }, 'Assigned:'), assignSel, priSel, btn('Save', saveMeta)),
      h('div', { class: 'small mute' }, 'Player: ', can('users.view') ? h('a', { onclick: () => go('#/user/' + uid) }, t.player) : t.player, ` · ${t.category.replace(/_/g, ' ')} · opened ${fmt(t.created_at)}`, t.trade_ref ? ` · trade ${t.trade_ref}` : '', t.report_ref ? ` · report ${t.report_ref}` : '', t.item_ref ? ` · item ${t.item_ref}` : ''),
      h('div', { class: 'cols', style: 'grid-template-columns:1fr 380px' },
        h('div', { class: 'stack' },
          box('💬 Conversation', t.messages.map((m) => h('div', { class: 'msg' + (m.internal ? ' note' : '') }, h('div', { class: 'mh' }, h('b', {}, m.name), m.internal ? tag('Internal note', 't-yel') : m.staff ? tag('Staff', 't-blu') : tag('Player', 't-gry'), h('span', { class: 'mute' }, fmt(m.at))), h('div', { class: 'mb wrapcell' }, m.body))),
            t.events.filter((e) => e.event === 'quick_action').slice(-6).map((e) => h('div', { class: 'small mute' }, `» ${fmt(e.at)} – ${e.who}: ${e.detail}`))),
          box('✏ Reply', subt, replyBox, h('div', { class: 'row2', style: 'margin-top:6px' }, h('span', { class: 'mute small', style: 'margin-left:auto' }, 'Set status:'), statusSel,
            btn('Send', async () => { if (!replyBox.value.trim()) return toast('Write something first', true); await run(() => rpc('staff_ticket_reply', { p_id: tid, p_body: replyBox.value, p_internal: internal, p_status: statusSel.value || null }), internal ? 'Note added' : 'Reply sent'); route(); }, 'pri'))),
          t.other_tickets.length ? box('📁 Other tickets from this player', table(['ID', 'Subject', 'Status'], t.other_tickets.map((o) => h('tr', {}, h('td', {}, h('a', { onclick: () => go('#/ticket/' + o.id) }, o.code)), h('td', {}, o.subject), h('td', {}, st(o.status)))))) : null),
        h('div', { class: 'stack' },
          box(`👤 ${t.player}`, h('div', { class: 'small' }, `Joined ${fmt(t.player_info.created_at)} · ${t.player_info.coins} coins · ${t.player_info.warnings} warning(s) · ${t.player_info.restrictions} active restriction(s) · ${t.player_info.tickets} ticket(s)`)),
          h('div', { class: 'box qa' }, h('div', { class: 'bt' }, '⚡ Quick actions'), h('div', { class: 'bb' },
            groups.map(([g, items]) => { const vis = items.filter((i) => i[0]); return vis.length ? h('div', { class: 'grp' }, h('b', {}, g), vis.map(([, l, f]) => btn(l, f, l === 'Resolve ticket' ? 'ok' : ''))) : null; }),
            h('div', { class: 'small mute' }, '🔑 = sensitive: needs a reason and is written to the audit log.'))),
          result))]);
  }

  // ----- reports
  const RVIEWS = [['open', 'All open'], ['unassigned', 'Unassigned'], ['urgent', 'Urgent'], ['mine', 'Mine'], ['closed', 'Recently closed']];
  const reportMenu = (a) => menu('⚑ Moderation', [...RVIEWS.map(([k, l]) => [k, l, null, '#/reports/' + k]), ['alerts', 'Trade alerts', counts.alerts_open, '#/alerts']], a);
  async function reports(view = 'open') {
    layout('reports', reportMenu(view), loading());
    const list = await rpc('staff_reports', { p_view: view });
    layout('reports', reportMenu(view), [...page([h('a', { onclick: () => go('#/reports') }, 'Reports'), ' » ', RVIEWS.find((v) => v[0] === view)?.[1]], 'Reports'),
      box('⚑ Queue', list.length ? table(['ID', 'Reported', 'Category', 'Severity', 'Status', 'Assigned', 'Due', 'Filed'], list.map((r) => h('tr', { style: 'cursor:pointer', onclick: () => go('#/report/' + r.id) },
        h('td', {}, h('a', {}, r.code)), h('td', {}, r.reported), h('td', {}, r.category.replace(/_/g, ' ')), h('td', {}, tag(r.severity, SEV[r.severity])), h('td', {}, st(r.status)), h('td', {}, r.assigned === 'System' ? '—' : r.assigned),
        h('td', {}, r.due_at && new Date(r.due_at) < new Date() && !['resolved', 'dismissed'].includes(r.status) ? tag('OVERDUE', 't-red') : fmt(r.due_at)), h('td', {}, fmt(r.created_at)))))
        : h('div', { class: 'mute' }, 'No reports here. 🎉'))]);
  }

  async function report(id) {
    layout('reports', reportMenu(''), loading());
    const r = await rpc('staff_report', { p_id: Number(id) });
    const roster = await rpc('staff_roster');
    const ri = r.reported_info, sug = r.suggestion;
    const STEPS = ['new', 'open', 'investigating', 'awaiting_info', 'escalated', 'resolved'];
    const idx = STEPS.indexOf(r.status === 'dismissed' ? 'resolved' : r.status);
    const steps = h('div', { class: 'steps' }, STEPS.map((s, i) => h('div', { class: 'st' + (i < idx ? ' d' : i === idx ? ' c' : '') }, (i < idx ? '✔ ' : i === idx ? '► ' : '') + (s === 'resolved' ? 'Resolved / Dismissed' : s.replace('_', ' ')))));
    const chat = (r.evidence.chat || []);
    const tr = r.evidence.trade;
    const assignSel = h('select', { class: 'fieldx', style: 'width:auto' }, h('option', { value: '' }, '— unassigned —'), roster.staff.filter((s) => s.active).map((s) => h('option', { value: s.user_id, selected: s.user_id === r.assigned_to }, s.name)));
    const setStatus = async (status, resolution) => { await run(() => rpc('staff_report_update', { p_id: r.id, p_status: status, p_assign: assignSel.value || null, p_resolution: resolution || null }), 'Report updated'); route(); };
    // web svg
    const web = (() => {
      const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('width', '300'); svg.setAttribute('height', '120'); svg.style.cssText = 'border:1px solid #D3DCE8;background:#F7F9FC;margin-top:8px';
      const add = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); return e; };
      ri.web.forEach((w, i) => { const ang = (i / Math.max(1, ri.web.length)) * Math.PI * 2; const x = 150 + Math.cos(ang) * 110, y = 60 + Math.sin(ang) * 44;
        add('line', { x1: 150, y1: 60, x2: x, y2: y, stroke: w.one_sided ? '#C0372E' : '#9FB1C9', 'stroke-width': 2 }); add('circle', { cx: x, cy: y, r: 7, fill: '#fff', stroke: '#7F95B3', 'stroke-width': 1.5 });
        const tx = add('text', { x: x + 9, y: y + 4, 'font-size': 9, fill: '#4A5A70', 'font-family': 'Verdana' }); tx.textContent = w.name; });
      add('circle', { cx: 150, cy: 60, r: 12, fill: '#F472B6', stroke: '#1C2B3D', 'stroke-width': 1.5 });
      return svg;
    })();
    // action form
    const kinds = [['warn', 'Warning', 'mod.warn'], ['reminder', 'Friendly reminder', 'mod.warn'], ['chat_restrict', 'Restrict chat', 'mod.chat_restrict'], ['trade_restrict', 'Restrict trading', 'mod.trade_restrict'],
      ['room_restrict', 'Restrict rooms', 'mod.room_restrict'], ['suspend', 'Suspend (temporary)', 'mod.suspend'], ['perm_suspend', 'Suspend (permanent)', 'mod.perm_suspend']].filter((k) => can(k[2]));
    let kind = sug.kind && kinds.some((k) => k[0] === sug.kind) ? sug.kind : kinds[0]?.[0];
    const hours = h('input', { type: 'number', class: 'fieldx', style: 'width:70px', value: sug.hours || 24 });
    const policy = h('input', { class: 'fieldx', value: sug.policy });
    const reason = h('textarea', { class: 'fieldx', rows: 3, placeholder: 'Reason (required, shown to the player and saved to the audit log)' });
    const opts = h('div');
    const drawOpts = () => opts.replaceChildren(...kinds.map(([k, l]) => h('div', { class: 'opt', style: 'cursor:pointer', onclick: () => { kind = k; drawOpts(); } }, h('span', { class: 'rad' + (k === kind ? ' on' : '') }), k === kind ? h('b', {}, l) : l,
      k === kind && ['chat_restrict', 'trade_restrict', 'room_restrict', 'suspend'].includes(k) ? [' for ', hours, ' hours'] : null)));
    drawOpts();
    const freezeTradeItems = tr && can('items.freeze') ? tr.items.filter((i) => !i.frozen) : [];
    layout('reports', reportMenu(''), [
      ...page([h('a', { onclick: () => go('#/reports') }, 'Reports'), ' » ', r.category.replace(/_/g, ' '), ' » ', r.code], `Report ${r.code}: ${r.reported_name} – ${r.category.replace(/_/g, ' ')}`, tag(r.severity.toUpperCase(), SEV[r.severity]),
        r.due_at && !['resolved', 'dismissed'].includes(r.status) ? tag((new Date(r.due_at) < new Date() ? 'Overdue since ' : 'Due ') + fmt(r.due_at), 't-yel') : null,
        h('span', { style: 'margin-left:auto', class: 'mute' }, 'Assigned to:'), assignSel, btn('Save', () => setStatus(r.status === 'new' ? 'open' : r.status))),
      steps,
      h('div', { class: 'cols' }, h('div', { class: 'stack' },
        box(['⚠ Why this is ', r.severity, ' severity ', tag('reasons shown, no hidden score', 't-gry')],
          h('div', {}, h('b', {}, `Reported by ${r.reporter_name || '(deleted)'} · ${fmt(r.created_at)}: `), h('i', {}, r.details || '(no details written)')),
          h('div', { class: 'why' }, r.severity_reasons.length ? r.severity_reasons.map((x) => tag(x, 't-yel')) : tag('No extra risk signals', 't-gry'))),
        box('📎 Evidence', h('div', { style: 'display:grid;grid-template-columns:1.3fr 1fr;gap:10px' },
          h('div', {}, h('div', { class: 'small mute', style: 'margin-bottom:4px' }, `Room ${r.room_id || '—'} · messages around the report · reported lines highlighted`),
            chat.length ? table(['Time', 'Player', 'Message'], chat.map((m) => h('tr', { class: m.reported ? 'hl' : '' }, h('td', {}, new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })), h('td', {}, m.user_id === r.reported ? h('b', {}, m.user) : m.user), h('td', { class: 'wrapcell' }, m.body))))
              : h('div', { class: 'mute' }, 'No chat attached.')),
          h('div', {}, h('div', { class: 'small mute', style: 'margin-bottom:4px' }, tr ? `Trade record ${tr.code}` : 'No trade attached'),
            tr ? [table(['Player', 'Gave'], [h('tr', {}, h('td', {}, tr.a_name), h('td', {}, tr.items.filter((i) => i.from === tr.a).map((i) => i.name).join(', ') || 'Nothing', tr.a_coins ? ` + ${tr.a_coins} coins` : '')),
              h('tr', {}, h('td', {}, tr.b_name), h('td', {}, tr.items.filter((i) => i.from === tr.b).map((i) => i.name).join(', ') || 'Nothing', tr.b_coins ? ` + ${tr.b_coins} coins` : ''))]),
              h('div', { class: 'small', style: 'margin-top:6px;line-height:1.7' }, tr.events.map((e) => h('div', {}, `${new Date(e.at).toLocaleTimeString()} ${e.user || ''} ${e.event}`))),
              freezeTradeItems.length ? h('div', { style: 'margin-top:6px' }, btn('❄ Freeze traded items (evidence hold)', async () => { for (const i of freezeTradeItems) await run(() => rpc('staff_freeze_item', { p_inv: i.inv_id, p_freeze: true, p_reason: 'Evidence hold for ' + r.code, p_report: r.id })); toast('Items frozen'); route(); })) : null] : null))),
        box(['🔗 Related reports (30 days) ', r.related.length >= 2 ? tag(`Pattern: ${r.related.length + 1} reports on this player`, 't-red') : null],
          r.related.length ? table(['ID', 'Category', 'Reporter', 'Status', 'Date'], r.related.map((x) => h('tr', {}, h('td', {}, h('a', { onclick: () => go('#/report/' + x.id) }, x.code)), h('td', {}, x.category), h('td', {}, x.reporter || '—'), h('td', {}, st(x.status)), h('td', {}, fmt(x.at))))) : h('div', { class: 'mute' }, 'No other reports on this player.')),
        box('🕑 Activity log & staff notes', table(['Time', 'By', 'Event'], [...r.events.map((e) => ({ at: e.at, who: e.who, text: `${e.event}${e.detail ? ': ' + e.detail : ''}` })), ...r.notes.map((n) => ({ at: n.at, who: n.who, text: 'Note: ' + n.body, note: true }))]
          .sort((a, b) => new Date(a.at) - new Date(b.at)).map((e) => h('tr', { class: e.note ? 'hl' : '' }, h('td', {}, fmt(e.at)), h('td', {}, e.who), h('td', { class: 'wrapcell' }, e.text)))),
          (() => { const n = h('input', { class: 'inp', style: 'flex:1;color:#1C2B3D', placeholder: 'Add a staff note (players can\'t see this)…' }); return h('div', { class: 'row2', style: 'margin-top:8px' }, n, btn('Add note', async () => { if (!n.value.trim()) return; await run(() => rpc('staff_report_note', { p_id: r.id, p_body: n.value }), 'Note added'); route(); })); })())),
      h('div', { class: 'stack' },
        box('👤 Reported player', h('div', { class: 'row2' }, h('b', { style: 'font-size:13px' }, can('users.view') ? h('a', { onclick: () => go('#/user/' + ri.id) }, r.reported_name) : r.reported_name), h('span', { class: 'small mute' }, `joined ${fmt(ri.created_at)}`)),
          h('div', { class: 'kv' }, h('div', {}, 'Warnings', h('b', {}, ri.warnings)), h('div', {}, 'Active limits', h('b', {}, ri.active_restrictions.join(', ') || 'None')), h('div', {}, 'Trades', h('b', {}, ri.trades)), h('div', {}, 'One-sided', h('b', { style: ri.one_sided ? 'color:#A3261C' : '' }, ri.one_sided))),
          ri.web.length ? [web, h('div', { class: 'small mute' }, 'Red = items went to this player with nothing back.')] : null),
        box('👤 Reporter', h('b', {}, r.reporter_name || '(deleted)'), h('span', { class: 'small mute' }, ` · ${r.reporter_info.upheld} of ${r.reporter_info.filed} reports upheld · ${r.reporter_info.dismissed} dismissed (staff only)`)),
        can('reports.act') && !['resolved', 'dismissed'].includes(r.status) ? box('🔨 Take action',
          h('div', { class: 'ladder' }, h('b', { style: 'color:#5A2FB0' }, `Suggested – ${sug.policy}`), h('div', { class: 'small', style: 'margin:3px 0 5px' }, sug.text), btn('Use suggestion', () => { if (kinds.some((k) => k[0] === sug.kind)) { kind = sug.kind; if (sug.hours) hours.value = sug.hours; drawOpts(); } else toast('You do not have permission for the suggested action', true); })),
          kinds.length ? opts : h('div', { class: 'mute' }, 'You cannot take moderation actions.'),
          h('div', { style: 'margin:6px 0' }, h('div', { class: 'small mute' }, 'Policy'), policy), reason,
          h('div', { class: 'small mute', style: 'margin:4px 0' }, 'The player is told which rule and how to appeal. The reporter is told it was handled (no details).'),
          h('div', { class: 'row2' },
            kinds.length ? btn('Apply & resolve', async () => {
              if (!reason.value.trim()) return toast('A reason is required', true);
              if (kind === 'perm_suspend' && !confirm('Permanently suspend this player? This is a serious action.')) return;
              const code = await run(() => rpc('staff_mod_action', { p_user: r.reported, p_kind: kind, p_hours: ['warn', 'reminder', 'perm_suspend'].includes(kind) ? null : Number(hours.value), p_reason: reason.value, p_policy: policy.value, p_report: r.id }));
              await setStatus('resolved', `${code}: ${reason.value}`);
            }, 'ok') : null,
            btn('Need info', () => setStatus('awaiting_info')), btn('Investigating', () => setStatus('investigating')), btn('Escalate', () => setStatus('escalated')),
            btn('Dismiss', async () => { const a = await ask('Dismiss report', [{ name: 'why', label: 'Why no rule was broken', type: 'textarea', required: true }], 'Dismiss', true); if (a) setStatus('dismissed', a.why); }, 'dan')))
          : box('✔ Outcome', h('div', {}, st(r.status), ' ', r.resolution || ''))))]);
  }

  async function alerts() {
    layout('alerts', reportMenu('alerts'), loading());
    const list = await rpc('staff_trade_alerts', { p_status: 'all' });
    layout('alerts', reportMenu('alerts'), [...page('Moderation » Trade alerts', 'Trade alerts'),
      h('div', { class: 'small mute' }, 'Automatic flags for review. They never punish anyone by themselves.'),
      box('🚩 Alerts', list.length ? table(['When', 'Player', 'Kind', 'Why', 'Trade', 'Status', ''], list.map((a) => h('tr', {}, h('td', {}, fmt(a.at)), h('td', {}, can('users.view') ? h('a', { onclick: () => go('#/user/' + a.user_id) }, a.player) : a.player),
        h('td', {}, a.kind.replace(/_/g, ' ')), h('td', {}, a.reason), h('td', {}, a.trade || '—'), h('td', {}, st(a.status)),
        h('td', {}, a.status === 'open' ? [btn('Investigate', async () => { await run(() => rpc('staff_alert_update', { p_id: a.id, p_status: 'investigating' })); route(); }), ' ', btn('Escalate', async () => { await run(() => rpc('staff_alert_update', { p_id: a.id, p_status: 'escalated' })); route(); }), ' ', btn('Dismiss', async () => { await run(() => rpc('staff_alert_update', { p_id: a.id, p_status: 'dismissed' })); route(); })] : null))))
        : h('div', { class: 'mute' }, 'No alerts.'))]);
  }

  // ----- users
  async function search(q) {
    layout('users', null, loading());
    const res = await rpc('staff_search', { p_q: q });
    if (res.length === 1) { const x = res[0]; return go(x.type === 'player' ? '#/user/' + x.id : x.type === 'ticket' ? '#/ticket/' + x.id : x.type === 'report' ? '#/report/' + x.id : x.type === 'trade' ? '#/trade/' + x.label : '#/item/' + x.id); }
    layout('users', null, [...page('Search', `Results for “${q}”`), box('🔍 Results', res.length ? table(['Type', 'Match', 'Details'], res.map((x) => h('tr', { style: 'cursor:pointer', onclick: () => go(x.type === 'player' ? '#/user/' + x.id : x.type === 'ticket' ? '#/ticket/' + x.id : x.type === 'report' ? '#/report/' + x.id : x.type === 'trade' ? '#/trade/' + x.label : '#/item/' + x.id) },
      h('td', {}, x.type), h('td', {}, h('a', {}, x.label)), h('td', {}, x.sub)))) : h('div', { class: 'mute' }, 'Nothing found (or you do not have permission to see it).'))]);
  }
  async function users() {
    layout('users', null, [...page('Users', 'Find a player'), box('🔍 Search', h('div', { class: 'small' }, 'Use the Quick search on the left: type a username (or the start of one), or an ID like T-1001, R-2201, TR-58001 or IT-12.'))]);
  }
  async function user(id) {
    layout('users', null, loading());
    const u = await rpc('staff_user', { p_user: id });
    const inv = await rpc('staff_inventory', { p_user: id });
    const trades = can('trades.view') ? await rpc('staff_user_trades', { p_user: id }) : [];
    const ledger = await rpc('staff_ledger', { p_user: id });
    const reasonQ = (t, danger) => ask(t, [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }], 'Confirm', danger);
    layout('users', null, [...page([h('a', { onclick: () => go('#/users') }, 'Users'), ' » ', u.username], `Player: ${u.username}`, u.staff_role ? tag('STAFF: ' + u.staff_role, 't-pur') : null,
      u.restrictions.some((x) => x.active) ? tag('RESTRICTED', 't-red') : tag('Good standing', 't-grn')),
      h('div', { class: 'cols', style: 'grid-template-columns:1fr 1fr' }, h('div', { class: 'stack' },
        box('👤 Account', h('div', { class: 'kv' }, h('div', {}, 'Joined', h('b', {}, fmt(u.created_at))), h('div', {}, 'Last seen', h('b', {}, fmt(u.last_seen))), h('div', {}, 'Coins', h('b', {}, u.coins)), h('div', {}, 'Reports filed', h('b', {}, u.reports_filed)), h('div', {}, 'Chat filter hits (7d)', h('b', {}, u.filter_hits_7d)), h('div', {}, 'Last room', h('b', {}, u.last_room || '—'))),
          h('div', { class: 'row2', style: 'margin-top:8px' },
            can('mod.warn') ? btn('Warn', async () => { const a = await reasonQ('Send warning'); if (a) { await run(() => rpc('staff_mod_action', { p_user: id, p_kind: 'warn', p_hours: null, p_reason: a.reason }), 'Warning sent'); route(); } }) : null,
            can('mod.chat_restrict') ? btn('Restrict chat 24h', async () => { const a = await reasonQ('Restrict chat for 24 hours'); if (a) { await run(() => rpc('staff_mod_action', { p_user: id, p_kind: 'chat_restrict', p_hours: 24, p_reason: a.reason }), 'Chat restricted'); route(); } }) : null,
            can('mod.trade_restrict') ? btn('Restrict trading 7d', async () => { const a = await reasonQ('Restrict trading for 7 days'); if (a) { await run(() => rpc('staff_mod_action', { p_user: id, p_kind: 'trade_restrict', p_hours: 168, p_reason: a.reason }), 'Trading restricted'); route(); } }) : null,
            can('mod.suspend') ? btn('Suspend…', async () => { const a = await ask('Temporary suspension', [{ name: 'hours', label: 'Hours (1–720)', type: 'number', required: true, value: 72 }, { name: 'reason', label: 'Reason', type: 'textarea', required: true }], 'Suspend', true); if (a) { await run(() => rpc('staff_mod_action', { p_user: id, p_kind: 'suspend', p_hours: Number(a.hours), p_reason: a.reason }), 'Suspended'); route(); } }, 'dan') : null,
            can('economy.adjust') ? btn('Adjust coins', async () => { const a = await ask('Adjust coins', [{ name: 'delta', label: 'Amount (use - to remove)', type: 'number', required: true }, { name: 'reason', label: 'Reason', type: 'textarea', required: true }]); if (a) { await run(() => rpc('staff_adjust_coins', { p_user: id, p_delta: Number(a.delta), p_reason: a.reason }), 'Coins adjusted'); route(); } }) : null)),
        box('⛔ Restrictions & actions', u.actions.length ? table(['When', 'Action', 'Reason', 'By', ''], u.actions.map((a) => h('tr', {}, h('td', {}, fmt(a.at)), h('td', {}, a.code + ' ' + a.kind.replace(/_/g, ' ') + (a.hours ? ` ${a.hours}h` : '')), h('td', { class: 'wrapcell' }, (a.policy ? a.policy + ': ' : '') + a.reason), h('td', {}, a.staff),
          h('td', {}, a.reversed ? tag('lifted', 't-gry') : can('mod.lift') && !['freeze_item', 'unfreeze_item', 'note'].includes(a.kind) ? btn('Lift', async () => { const x = await reasonQ('Lift ' + a.code); if (x) { await run(() => rpc('staff_lift_action', { p_action: a.id, p_reason: x.reason }), 'Lifted'); route(); } }) : null))))
          : h('div', { class: 'mute' }, 'No moderation history.')),
        box('⚑ Reports against', u.reports_against.length ? table(['ID', 'Category', 'Status', 'Date'], u.reports_against.map((x) => h('tr', {}, h('td', {}, can('reports.view') ? h('a', { onclick: () => go('#/report/' + x.id) }, x.code) : x.code), h('td', {}, x.category), h('td', {}, st(x.status)), h('td', {}, fmt(x.at))))) : h('div', { class: 'mute' }, 'None.')),
        box('✉ Tickets', u.tickets.length ? table(['ID', 'Subject', 'Status'], u.tickets.map((x) => h('tr', {}, h('td', {}, can('tickets.view') ? h('a', { onclick: () => go('#/ticket/' + x.id) }, x.code) : x.code), h('td', {}, x.subject), h('td', {}, st(x.status))))) : h('div', { class: 'mute' }, 'None.')),
        box('📝 Staff notes', u.notes.map((n) => h('div', { class: 'msg note' }, h('div', { class: 'mh' }, h('b', {}, n.who), h('span', { class: 'mute' }, fmt(n.at))), h('div', { class: 'mb wrapcell' }, n.body))),
          (() => { const n = h('input', { class: 'inp', style: 'flex:1;color:#1C2B3D', placeholder: 'Add a note…' }); return h('div', { class: 'row2' }, n, btn('Add', async () => { if (!n.value.trim()) return; await run(() => rpc('staff_note', { p_user: id, p_body: n.value }), 'Saved'); route(); })); })())),
      h('div', { class: 'stack' },
        box(`🎒 Inventory (${inv.length})`, inv.length ? table(['Item', 'Rarity', 'ID', 'Source', ''], inv.map((i) => h('tr', {}, h('td', {}, i.name), h('td', {}, i.rarity), h('td', {}, h('a', { onclick: () => go('#/item/' + i.inv_id) }, 'IT-' + i.inv_id)), h('td', {}, i.source),
          h('td', {}, can('items.freeze') ? btn(i.frozen ? 'Unfreeze' : 'Freeze', async () => { const a = await reasonQ((i.frozen ? 'Unfreeze ' : 'Freeze ') + 'IT-' + i.inv_id); if (a) { await run(() => rpc('staff_freeze_item', { p_inv: i.inv_id, p_freeze: !i.frozen, p_reason: a.reason }), 'Done'); route(); } }) : i.frozen ? '❄' : null)))) : h('div', { class: 'mute' }, 'Empty.')),
        can('trades.view') ? box('⇄ Trades', trades.length ? table(['Trade', 'With', 'Gave', 'Got', 'Status', 'When'], trades.map((x) => h('tr', {}, h('td', {}, h('a', { onclick: () => go('#/trade/' + x.code) }, x.code)), h('td', {}, x.with), h('td', {}, x.gave), h('td', {}, x.got), h('td', {}, st(x.status)), h('td', {}, fmt(x.at))))) : h('div', { class: 'mute' }, 'No trades.')) : null,
        box('🪙 Coin ledger (last 50)', ledger.length ? table(['When', 'Change', 'Balance', 'Reason', 'Ref'], ledger.map((l) => h('tr', {}, h('td', {}, fmt(l.at)), h('td', { style: l.delta < 0 ? 'color:#A3261C' : 'color:#2C6E24' }, (l.delta > 0 ? '+' : '') + l.delta), h('td', {}, l.balance), h('td', {}, l.reason + (l.staff !== 'System' ? ` (${l.staff})` : '')), h('td', {}, l.ref || '—')))) : h('div', { class: 'mute' }, 'No entries.'))))]);
  }
  async function trade(code) {
    layout('users', null, loading());
    const r = await rpc('staff_trade', { p_code: code });
    layout('users', null, [...page('Trades', `Trade ${r.code}`, st(r.status)), box('⇄ Details',
      table(['Player', 'Gave'], [[r.a, r.a_name, r.a_coins], [r.b, r.b_name, r.b_coins]].map(([pid, n, c]) => h('tr', {}, h('td', {}, h('a', { onclick: () => go('#/user/' + pid) }, n)), h('td', {}, r.items.filter((i) => i.from === pid).map((i) => `${i.name} (IT-${i.inv_id}, now ${i.now_owner}${i.frozen ? ' ❄' : ''})`).join(', ') || 'Nothing', c ? ` + ${c} coins` : '')))),
      h('div', { style: 'margin-top:8px' }, table(['Time', 'Event', 'By'], r.events.map((e) => h('tr', {}, h('td', {}, fmt(e.at)), h('td', {}, e.event), h('td', {}, e.user || '—'))))),
      can('trades.reverse') && r.status === 'completed' ? h('div', { style: 'margin-top:8px' }, btn('Reverse trade 🔑', async () => { const a = await ask('Reverse ' + r.code, [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }], 'Reverse', true); if (a) { toast(await run(() => rpc('staff_reverse_trade', { p_code: r.code, p_reason: a.reason }))); route(); } }, 'dan')) : null)]);
  }
  async function item(id) {
    layout('users', null, loading());
    const r = await rpc('staff_item_history', { p_inv: Number(id) });
    layout('users', null, [...page('Items', `Item IT-${id}: ${r.item?.name ?? '?'}`, r.item?.frozen ? tag('FROZEN', 't-blu') : null), box('📜 Ownership history', h('div', { class: 'small' }, `Owned by ${r.item?.owner}`),
      table(['When', 'From', 'To', 'Why', 'Ref'], r.history.map((x) => h('tr', {}, h('td', {}, fmt(x.at)), h('td', {}, x.from || '—'), h('td', {}, x.to || '—'), h('td', {}, x.reason + (x.staff !== 'System' ? ` (${x.staff})` : '')), h('td', {}, x.ref || '—')))))]);
  }

  async function audit() {
    const act = h('input', { class: 'inp', placeholder: 'Action starts with… (mod., item., trade.)', style: 'color:#1C2B3D' });
    const tgt = h('input', { class: 'inp', placeholder: 'Player name or ref', style: 'color:#1C2B3D' });
    const out = h('div', {}, loading());
    const load = async () => {
      const rows = await run(() => rpc('staff_audit', { p_action: act.value.trim() || null, p_target: tgt.value.trim() || null, p_limit: 200 }));
      out.replaceChildren(table(['#', 'When', 'Staff', 'Action', 'Target', 'Ref', 'Reason', 'Before → After'], rows.map((a) => h('tr', {}, h('td', {}, a.id), h('td', {}, fmt(a.at)), h('td', {}, a.staff), h('td', {}, a.action), h('td', {}, a.target || '—'), h('td', {}, a.ref || '—'), h('td', { class: 'wrapcell' }, a.reason || ''),
        h('td', { class: 'small' }, a.before || a.after ? `${JSON.stringify(a.before ?? {})} → ${JSON.stringify(a.after ?? {})}` : '')))));
    };
    layout('audit', null, [...page('Audit', 'Audit log'), h('div', { class: 'small mute' }, 'Append-only. Entries cannot be edited or deleted, and reading this log is itself logged.'),
      box('🔎 Filter', h('div', { class: 'row2' }, act, tgt, btn('Apply', load, 'pri'))), box('📜 Entries', out)]);
    load();
  }
  async function roles() {
    const r = await rpc('staff_roster');
    layout('roles', null, [...page('Admin', 'Roles and permissions'), h('div', { class: 'small mute' }, 'Read-only for now. Editing roles from the panel arrives in Phase 5.'),
      box('🔑 Permission matrix', table(['Permission', ...r.roles.map((x) => x.name)], r.permissions.map((p) => h('tr', {}, h('td', { title: p.description }, p.id), r.roles.map((x) => h('td', { style: 'text-align:center' }, x.perms.includes(p.id) ? '✔' : '')))))),
      box('👥 Staff', table(['Name', 'Role', 'Active'], r.staff.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, s.role), h('td', {}, s.active ? 'yes' : 'no')))))]);
  }

  // ---------- router
  async function route() {
    const [, p1, p2] = (location.hash || '#/dashboard').split('/');
    try {
      if (!counts.tickets_open && p1 !== 'dashboard') counts = await rpc('staff_dashboard').catch(() => ({}));
      switch (p1) {
        case 'tickets': return await tickets(p2 || 'mine');
        case 'ticket': return await ticket(p2);
        case 'reports': return await reports(p2 || 'open');
        case 'report': return await report(p2);
        case 'alerts': return await alerts();
        case 'users': return await users();
        case 'user': return await user(p2);
        case 'search': return await search(decodeURIComponent(p2 || ''));
        case 'trade': return await trade(decodeURIComponent(p2));
        case 'item': return await item(p2);
        case 'audit': return await audit();
        case 'roles': return await roles();
        default: return await dashboard();
      }
    } catch (e) { layout(p1, null, box('✖ Error', h('div', {}, e.message))); }
  }

  // ---------- login
  function login(msg) {
    const email = h('input', { class: 'fieldx', type: 'email', placeholder: 'Email' });
    const pass = h('input', { class: 'fieldx', type: 'password', placeholder: 'Password' });
    const err = h('div', { style: 'color:#A3261C;font-weight:bold;min-height:16px;margin:6px 0' }, msg || '');
    const submit = async () => {
      err.textContent = '';
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      if (error) { err.textContent = error.message; return; }
      start();
    };
    pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    root.replaceChildren(h('div', { class: 'hdr' }, h('div', { class: 'logo' }, '✳ Snowfall', h('small', {}, 'Staff Control Panel'))),
      h('div', { class: 'loginbox' }, box('🔒 Staff login', h('div', { class: 'small mute', style: 'margin-bottom:8px' }, 'Use the same email and password as your Snowfall account. Only staff can sign in here.'),
        email, h('div', { style: 'height:6px' }), pass, err, btn('Log in', submit, 'pri'))));
  }
  async function start() {
    const { data } = await sb.auth.getSession();
    if (!data.session) return login();
    try { ME = await rpc('staff_me'); } catch (e) { ME = null; }
    if (!ME) { await sb.auth.signOut(); return login('This account is not a staff account.'); }
    window.addEventListener('hashchange', route);
    route();
  }
  start();
})();
