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
  const TABS = [['dashboard', 'Dashboard', null], ['tickets', 'Tickets', 'tickets.view'], ['reports', 'Reports', 'reports.view'], ['cases', 'Cases', 'reports.view'], ['appeals', 'Appeals', 'appeals.review'],
    ['alerts', 'Trade alerts', 'trades.view'], ['users', 'Users', 'users.view'], ['events', 'Events', null], ['analytics', 'Analytics', null], ['audit', 'Audit log', 'audit.view'], ['ops', 'Live ops', 'admin.ops'], ['ai', 'AI', 'ai.manage'], ['roles', 'Roles', null]];
  let counts = {};
  function layout(active, left, main) {
    const n = { tickets: counts.tickets_open, reports: counts.reports_open, alerts: counts.alerts_open };
    root.replaceChildren(
      h('div', { class: 'hdr' }, h('div', { class: 'logo' }, '✳ Snowfall', h('small', {}, 'Staff Control Panel')),
        h('div', { class: 'who' }, 'Logged in as ', h('b', {}, `${ME.display_name} (${ME.role_name})`), ' · ', h('a', { onclick: async () => { await sb.auth.signOut(); location.reload(); } }, 'Log out'))),
      h('div', { class: 'tabsbar' }, TABS.filter(([, , p]) => !p || can(p)).map(([k, l]) => h('div', { class: 'tb' + (k === active ? ' on' : ''), onclick: () => go('#/' + k) }, l, n[k] ? h('span', { class: 'n' }, n[k]) : null))),
      h('div', { class: 'wrap' }, h('div', { class: 'left' }, searchBox(), left || null, box('👥 Staff online now', staffBox)), h('div', { class: 'main' }, main, h('div', { class: 'foot' }, 'Snowfall Staff Panel · every action is logged to the audit log'))));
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
    const saved = await rpc('staff_saved_replies').catch(() => []);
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
      ['ACCOUNT', [[can('users.view'), 'Mod profile', () => go('#/user/' + uid)], [can('mod.spectate'), 'Watch live 👁', () => go('#/watch/' + uid)],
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
    // saved replies, tags, merge, error log, AI assistant
    const savedSel = h('select', { class: 'fieldx', style: 'width:auto', onchange: () => { const r = saved.find((x) => String(x.id) === savedSel.value); if (r) { replyBox.value = (replyBox.value ? replyBox.value + '\n\n' : '') + r.body; savedSel.value = ''; internal = false; drawSub(); } } },
      h('option', { value: '' }, 'Insert saved reply…'), saved.map((r) => h('option', { value: r.id }, r.title)));
    const savedRow = h('div', { class: 'row2', style: 'margin-bottom:6px' }, savedSel, can('tickets.assign') ? btn('Save as saved reply', async () => { if (!replyBox.value.trim()) return toast('Write the reply first', true); const a = await ask('Save reply', [{ name: 't', label: 'Title', required: true }], 'Save'); if (a) await run(() => rpc('staff_saved_reply_save', { p_title: a.t, p_body: replyBox.value }), 'Saved for everyone'); }) : null);
    const mergeFn = async () => { const a = await ask('Merge this ticket into another', [{ name: 'code', label: 'Other ticket from the same player (T-…)', required: true }], 'Merge', true); if (!a) return; const r = await run(() => rpc('staff_search', { p_q: a.code })); const x = r.find((y) => y.type === 'ticket'); if (!x) return toast('Ticket not found', true); await run(() => rpc('staff_ticket_merge', { p_from: tid, p_into: x.id }), 'Merged'); go('#/ticket/' + x.id); };
    const tagsBox = box('🏷 Tags', h('div', { class: 'row2' }, (t.tags || []).length ? t.tags.map((x) => tag(x, x === 'has-error-log' ? 't-red' : 't-blu')) : h('span', { class: 'mute' }, 'No tags'),
      btn('Edit', async () => { const a = await ask('Tags (comma separated)', [{ name: 'tags', label: 'e.g. bug, scam, vip', value: (t.tags || []).join(', ') }], 'Save'); if (a) { await run(() => rpc('staff_ticket_tags', { p_id: tid, p_tags: a.tags.split(',') }), 'Tags saved'); route(); } })));
    const logArr = Array.isArray(t.client_log) ? t.client_log : [];
    const errorBox = logArr.length || t.device ? box(`🐞 Player's error log (${logArr.length} entries)`,
      t.device ? h('div', { class: 'small', style: 'margin-bottom:6px' }, `Build ${t.device.build} · ${t.device.screen} · viewport ${t.device.viewport} · ${t.device.lang} · ${t.device.online ? 'online' : 'OFFLINE'} · room ${t.device.room || '—'}`, h('div', { class: 'mute' }, t.device.ua)) : null,
      logArr.length ? h('div', { style: 'max-height:260px;overflow:auto' }, table(['Time', 'Type', 'Message'], logArr.slice().reverse().map((e) => h('tr', { class: /error|promise/.test(e.type) ? 'hl' : '' }, h('td', {}, new Date(e.t).toLocaleTimeString()), h('td', {}, e.type), h('td', { class: 'wrapcell small' }, e.msg))))) : h('div', { class: 'mute' }, 'No errors were recorded on the device.')) : null;
    const allQA = groups.flatMap(([, items]) => items.filter((i) => i[0]).map(([, l, f]) => [l, f]));
    const aiOut = h('div');
    const aiBox = box('✨ AI assistant (suggestions only)', aiOut, h('div', {}, btn('Ask the AI assistant', async () => {
      aiOut.replaceChildren(h('div', { class: 'mute' }, 'Thinking…'));
      const { data, error } = await sb.functions.invoke('support-ai', { body: { ticket_id: tid } });
      const msg = error ? (await error.context?.json?.().catch(() => null))?.error || error.message : data?.error;
      if (msg) return aiOut.replaceChildren(h('div', { style: 'color:#A3261C' }, msg));
      aiOut.replaceChildren(h('div', { style: 'margin-bottom:6px' }, data.summary),
        h('div', { class: 'row2 small' }, 'Suggested: ', tag(data.category || '—', 't-gry'), tag('priority ' + (data.priority || '—'), PRI[data.priority] || 't-gry'), data.escalate ? tag('escalate', 't-red') : null, (data.kb_refs || []).map((k) => tag(k, 't-pur'))),
        (data.missing_info || []).length ? h('div', { class: 'small', style: 'margin-top:4px' }, h('b', {}, 'Missing: '), data.missing_info.join('; ')) : null,
        (data.suggested_actions || []).length ? h('div', { class: 'row2', style: 'margin-top:6px' }, h('span', { class: 'small mute' }, 'Quick actions:'), data.suggested_actions.map((a) => { const m = allQA.find(([l]) => l.toLowerCase().startsWith(a.toLowerCase().split(' ')[0]) && l.toLowerCase().includes(a.toLowerCase().split(' ').slice(-1)[0])) || allQA.find(([l]) => l.toLowerCase().startsWith(a.toLowerCase())); return m ? btn(a, m[1]) : null; })) : null,
        data.draft_reply ? h('div', { class: 'msg', style: 'margin-top:6px' }, h('div', { class: 'mh' }, h('b', {}, 'Draft reply'), h('span', { class: 'mute small' }, data.model)), h('div', { class: 'mb wrapcell' }, data.draft_reply), h('div', { style: 'padding:0 8px 6px' }, btn('Use as draft', () => { replyBox.value = data.draft_reply; internal = false; drawSub(); replyBox.focus(); }))) : null);
    }, 'pri')));
    const statusSel = h('select', { class: 'fieldx', style: 'width:auto' }, [['', '(keep / waiting on player)'], ['waiting_player', 'Waiting on player'], ['waiting_staff', 'Waiting for staff'], ['escalated', 'Escalated'], ['resolved', 'Resolved'], ['closed', 'Closed']].map(([v, l]) => h('option', { value: v }, l)));
    const assignSel = h('select', { class: 'fieldx', style: 'width:auto' }, h('option', { value: '' }, '— unassigned —'), roster.staff.filter((s) => s.active).map((s) => h('option', { value: s.user_id, selected: s.user_id === t.assigned_to }, s.name)));
    const priSel = h('select', { class: 'fieldx', style: 'width:auto' }, ['low', 'normal', 'high', 'urgent'].map((p) => h('option', { value: p, selected: p === t.priority }, p)));
    const saveMeta = async () => { await run(() => rpc('staff_ticket_update', { p_id: tid, p_status: null, p_priority: priSel.value, p_assign: assignSel.value || null, p_tags: null }), 'Saved'); route(); };

    layout('tickets', ticketMenu(''), [
      ...page([h('a', { onclick: () => go('#/tickets') }, 'Tickets'), ' » ', t.code], `${t.code}: ${t.subject}`, tag(t.priority.toUpperCase(), PRI[t.priority]), st(t.status),
        h('span', { style: 'margin-left:auto', class: 'mute' }, 'Assigned:'), assignSel, priSel, btn('Save', saveMeta), can('tickets.assign') ? btn('Merge…', mergeFn) : null),
      h('div', { class: 'small mute' }, 'Player: ', can('users.view') ? h('a', { onclick: () => go('#/user/' + uid) }, t.player) : t.player, ` · ${t.category.replace(/_/g, ' ')} · opened ${fmt(t.created_at)}`, t.trade_ref ? ` · trade ${t.trade_ref}` : '', t.report_ref ? ` · report ${t.report_ref}` : '', t.item_ref ? ` · item ${t.item_ref}` : ''),
      h('div', { class: 'cols', style: 'grid-template-columns:1fr 380px' },
        h('div', { class: 'stack' }, aiBox, errorBox,
          box('💬 Conversation', t.messages.map((m) => h('div', { class: 'msg' + (m.internal ? ' note' : '') }, h('div', { class: 'mh' }, h('b', {}, m.name), m.internal ? tag('Internal note', 't-yel') : m.staff ? tag('Staff', 't-blu') : tag('Player', 't-gry'), h('span', { class: 'mute' }, fmt(m.at))), h('div', { class: 'mb wrapcell' }, m.body))),
            t.events.filter((e) => e.event === 'quick_action').slice(-6).map((e) => h('div', { class: 'small mute' }, `» ${fmt(e.at)} – ${e.who}: ${e.detail}`))),
          box('✏ Reply', subt, savedRow, replyBox, h('div', { class: 'row2', style: 'margin-top:6px' }, h('span', { class: 'mute small', style: 'margin-left:auto' }, 'Set status:'), statusSel,
            btn('Send', async () => { if (!replyBox.value.trim()) return toast('Write something first', true); await run(() => rpc('staff_ticket_reply', { p_id: tid, p_body: replyBox.value, p_internal: internal, p_status: statusSel.value || null }), internal ? 'Note added' : 'Reply sent'); route(); }, 'pri'))),
          t.other_tickets.length ? box('📁 Other tickets from this player', table(['ID', 'Subject', 'Status'], t.other_tickets.map((o) => h('tr', {}, h('td', {}, h('a', { onclick: () => go('#/ticket/' + o.id) }, o.code)), h('td', {}, o.subject), h('td', {}, st(o.status)))))) : null),
        h('div', { class: 'stack' },
          box(`👤 ${t.player}`, h('div', { class: 'small' }, `Joined ${fmt(t.player_info.created_at)} · ${t.player_info.coins} coins · ${t.player_info.warnings} warning(s) · ${t.player_info.restrictions} active restriction(s) · ${t.player_info.tickets} ticket(s)`)),
          tagsBox,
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
        h('span', { style: 'margin-left:auto', class: 'mute' }, 'Assigned to:'), assignSel, btn('Save', () => setStatus(r.status === 'new' ? 'open' : r.status)),
        can('reports.act') && r.assigned_to !== ME.user_id ? btn('Assign to me', async () => { await run(() => rpc('staff_report_claim', { p_id: r.id }), 'Assigned to you'); route(); }) : null,
        can('reports.act') ? btn(r.case_id ? 'Open case' : '+ Add to case', async () => {
          if (r.case_id) return go('#/case/' + r.case_id);
          const list = await rpc('staff_cases');
          const a = await ask('Add to case', [{ name: 'c', label: 'Case', type: 'select', options: [['new', '➕ New case'], ...list.filter((c) => c.status !== 'closed').map((c) => [String(c.id), `${c.code} ${c.title}`])] }, { name: 't', label: 'Title (for a new case)', value: `${r.reported_name} – ${r.category}` }], 'Add');
          if (!a) return;
          const id = a.c === 'new' ? await run(() => rpc('staff_case_create', { p_title: a.t || r.code, p_summary: r.details || '', p_kind: 'report', p_ref: r.code })) : Number(a.c);
          if (a.c !== 'new') await run(() => rpc('staff_case_link', { p_id: id, p_kind: 'report', p_ref: r.code }));
          await run(() => rpc('staff_case_link', { p_id: id, p_kind: 'player', p_ref: r.reported_name }));
          go('#/case/' + id);
        }) : null),
      steps,
      h('div', { class: 'cols' }, h('div', { class: 'stack' },
        box(['⚠ Why this is ', r.severity, ' severity ', tag('reasons shown, no hidden score', 't-gry')],
          h('div', {}, h('b', {}, `Reported by ${r.reporter_name || '(deleted)'} · ${fmt(r.created_at)}: `), h('i', {}, r.details || '(no details written)')),
          h('div', { class: 'why' }, r.severity_reasons.length ? r.severity_reasons.map((x) => tag(x, 't-yel')) : tag('No extra risk signals', 't-gry'))),
        box('📎 Evidence', h('div', { style: 'display:grid;grid-template-columns:1.3fr 1fr;gap:10px' },
          h('div', {}, h('div', { class: 'small mute', style: 'margin-bottom:4px' }, `Room ${r.room_id || '—'} · messages around the report · reported lines highlighted`),
            chat.length ? table(['Time', 'Player', 'Message', ''], chat.map((m) => h('tr', { class: m.reported ? 'hl' : '' }, h('td', {}, new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })), h('td', {}, m.user_id === r.reported ? h('b', {}, m.user) : m.user), h('td', { class: 'wrapcell' }, m.body),
              h('td', {}, m.user_id === r.reported && can('mod.warn') ? h('a', { class: 'small', onclick: async () => { const a = await ask('Hide this message from chat', [{ name: 'why', label: 'Reason', type: 'textarea', required: true }], 'Hide', true); if (a) await run(() => rpc('staff_hide_message', { p_msg: m.id, p_reason: a.why, p_report: r.id }), 'Message hidden'); } }, 'hide') : null))))
              : h('div', { class: 'mute' }, 'No chat attached.'),
            r.room_id ? h('div', { style: 'margin-top:6px' }, btn('Load more chat (±10 min)', async () => { const more = await run(() => rpc('staff_chat_context', { p_room: r.room_id, p_at: chat[0]?.at || r.created_at, p_minutes: 10 }));
              const d = h('div', { class: 'dlg', onclick: (e) => { if (e.target === d) d.remove(); } }, h('div', { class: 'box', style: 'width:720px;max-height:80vh;overflow:auto' }, h('div', { class: 'bt' }, `Room ${r.room_id} chat around the report`), h('div', { class: 'bb' },
                table(['Time', 'Player', 'Message'], more.map((m) => h('tr', { class: m.user === r.reported_name ? 'hl' : '' }, h('td', {}, fmt(m.at)), h('td', {}, m.user), h('td', { class: 'wrapcell' }, m.body + (m.status === 'hidden' ? ' (hidden)' : ''))))), btn('Close', () => d.remove()))));
              document.body.append(d); })) : null),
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
        box('👤 Reported player', h('div', { class: 'row2' }, h('b', { style: 'font-size:13px' }, can('users.view') ? h('a', { onclick: () => go('#/user/' + ri.id) }, r.reported_name) : r.reported_name), h('span', { class: 'small mute' }, `joined ${fmt(ri.created_at)}`), can('mod.spectate') ? btn('👁 Watch live', () => go('#/watch/' + ri.id)) : null),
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
      u.restrictions.some((x) => x.active) ? tag('RESTRICTED', 't-red') : tag('Good standing', 't-grn'), can('mod.spectate') ? h('span', { style: 'margin-left:auto' }, btn('👁 Watch live', () => go('#/watch/' + id), 'pri')) : null),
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
  // ================= Phase 5 pages =================
  const sel = (opts, val) => h('select', { class: 'fieldx', style: 'width:auto' }, opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l)));
  async function cases() {
    layout('cases', null, loading());
    const list = await rpc('staff_cases');
    layout('cases', null, [...page('Moderation » Cases', 'Investigation cases', can('reports.act') ? h('span', { style: 'margin-left:auto' }, btn('+ New case', async () => { const a = await ask('New case', [{ name: 'title', label: 'Title', required: true }, { name: 'summary', label: 'Summary', type: 'textarea' }], 'Create'); if (a) go('#/case/' + await run(() => rpc('staff_case_create', { p_title: a.title, p_summary: a.summary }))); }, 'pri')) : null),
      box('📁 Cases', list.length ? table(['ID', 'Title', 'Status', 'Priority', 'Links', 'Assigned', 'Updated'], list.map((c) => h('tr', { style: 'cursor:pointer', onclick: () => go('#/case/' + c.id) }, h('td', {}, h('a', {}, c.code)), h('td', {}, c.title), h('td', {}, st(c.status)), h('td', {}, tag(c.priority, PRI[c.priority])), h('td', {}, c.links), h('td', {}, c.assigned), h('td', {}, fmt(c.updated_at))))) : h('div', { class: 'mute' }, 'No cases yet. Open a report and choose "Add to case".'))]);
  }
  async function caseView(id) {
    layout('cases', null, loading());
    const c = await rpc('staff_case', { p_id: Number(id) });
    const findings = h('textarea', { class: 'fieldx', rows: 5 }); findings.value = c.findings;
    const status = sel([['open', 'Open'], ['investigating', 'Investigating'], ['escalated', 'Escalated'], ['closed', 'Closed']], c.status);
    const pri = sel(['low', 'normal', 'high', 'urgent'].map((x) => [x, x]), c.priority);
    const linkTo = (l) => l.kind === 'report' ? () => rpc('staff_search', { p_q: l.ref }).then((r) => r[0] && go('#/report/' + r[0].id)) : l.kind === 'player' ? () => rpc('staff_search', { p_q: l.ref }).then((r) => r[0] && go('#/user/' + r[0].id)) : l.kind === 'trade' ? () => go('#/trade/' + l.ref) : l.kind === 'ticket' ? () => rpc('staff_search', { p_q: l.ref }).then((r) => r[0] && go('#/ticket/' + r[0].id)) : () => go('#/item/' + l.ref.replace(/\D/g, ''));
    layout('cases', null, [...page([h('a', { onclick: () => go('#/cases') }, 'Cases'), ' » ', c.code], `${c.code}: ${c.title}`, st(c.status), tag(c.priority, PRI[c.priority])),
      h('div', { class: 'cols' }, h('div', { class: 'stack' },
        box('📝 Summary', h('div', { class: 'wrapcell' }, c.summary || '—')),
        box('🔗 Linked records', c.links.length ? table(['Type', 'Ref', 'Note', 'Added'], c.links.map((l) => h('tr', {}, h('td', {}, l.kind), h('td', {}, h('a', { onclick: linkTo(l) }, l.ref)), h('td', {}, l.note || ''), h('td', {}, `${l.by} · ${fmt(l.at)}`)))) : h('div', { class: 'mute' }, 'Nothing linked yet.'),
          can('reports.act') ? h('div', { style: 'margin-top:6px' }, btn('+ Link record', async () => { const a = await ask('Link a record', [{ name: 'kind', label: 'Type', type: 'select', options: [['report', 'Report (R-…)'], ['player', 'Player (username)'], ['trade', 'Trade (TR-…)'], ['ticket', 'Ticket (T-…)'], ['item', 'Item (IT-…)']] }, { name: 'ref', label: 'ID or username', required: true }, { name: 'note', label: 'Note' }], 'Link'); if (a) { await run(() => rpc('staff_case_link', { p_id: c.id, p_kind: a.kind, p_ref: a.ref, p_note: a.note || null }), 'Linked'); route(); } })) : null),
        box('🕑 Timeline', c.timeline.length ? table(['When', 'Who', 'What'], c.timeline.map((t) => h('tr', {}, h('td', {}, fmt(t.at)), h('td', {}, t.who), h('td', {}, `${t.action}: ${t.reason || ''}`)))) : h('div', { class: 'mute' }, 'No activity yet.'))),
      h('div', { class: 'stack' }, box('🔎 Findings & status', findings, h('div', { class: 'row2', style: 'margin-top:6px' }, status, pri, can('reports.act') ? btn('Save', async () => {
        let resolution = null; if (status.value === 'closed') { const a = await ask('Close case', [{ name: 'r', label: 'Resolution', type: 'textarea', required: true }], 'Close'); if (!a) return; resolution = a.r; }
        await run(() => rpc('staff_case_update', { p_id: c.id, p_status: status.value, p_priority: pri.value, p_findings: findings.value, p_resolution: resolution }), 'Saved'); route(); }, 'pri') : null),
        c.resolution ? h('div', { style: 'margin-top:6px' }, h('b', {}, 'Resolution: '), c.resolution) : null)))]);
  }
  async function appeals(view = 'open') {
    layout('appeals', menu('⚖ Appeals', [['open', 'Waiting for review', null, '#/appeals/open'], ['closed', 'Decided', null, '#/appeals/closed']], view), loading());
    const list = await rpc('staff_appeals', { p_view: view });
    layout('appeals', menu('⚖ Appeals', [['open', 'Waiting for review', null, '#/appeals/open'], ['closed', 'Decided', null, '#/appeals/closed']], view), [...page('Moderation » Appeals', 'Appeals'),
      h('div', { class: 'small mute' }, 'The staff member who took the action cannot decide its appeal. The original decision is kept; every change is audited.'),
      box('⚖ Appeals', list.length ? table(['ID', 'Player', 'Action', 'Original staff', 'Status', 'Filed'], list.map((a) => h('tr', { style: 'cursor:pointer', onclick: () => go('#/appeal/' + a.id) }, h('td', {}, h('a', {}, a.code)), h('td', {}, a.player), h('td', {}, `${a.action} ${a.kind.replace(/_/g, ' ')}`), h('td', {}, a.by), h('td', {}, st(a.status)), h('td', {}, fmt(a.at))))) : h('div', { class: 'mute' }, 'Nothing here.'))]);
  }
  async function appealView(id) {
    layout('appeals', null, loading());
    const a = await rpc('staff_appeal', { p_id: Number(id) }); const x = a.action;
    const note = h('textarea', { class: 'fieldx', rows: 3, placeholder: 'Decision note (sent to the player)' });
    const hrs = h('input', { type: 'number', class: 'fieldx', style: 'width:80px', placeholder: 'hours' });
    const decide = async (d) => { await run(() => rpc('staff_appeal_decide', { p_id: a.id, p_decision: d, p_note: note.value, p_new_hours: d === 'reduced' ? Number(hrs.value) : null }), 'Decision saved'); route(); };
    const open = ['pending', 'info_requested', 'escalated'].includes(a.status);
    layout('appeals', null, [...page([h('a', { onclick: () => go('#/appeals') }, 'Appeals'), ' » ', a.code], `Appeal ${a.code} from ${a.player}`, st(a.status)),
      h('div', { class: 'cols' }, h('div', { class: 'stack' },
        box('💬 Player\'s appeal', h('div', { class: 'wrapcell' }, a.body), h('div', { class: 'small mute' }, fmt(a.created_at))),
        box('🔨 Original decision (unchanged)', table(['Action', 'Reason', 'Policy', 'By', 'When', 'Ends'], [h('tr', {}, h('td', {}, `${x.code} ${x.kind.replace(/_/g, ' ')}${x.hours ? ' ' + x.hours + 'h' : ''}`), h('td', { class: 'wrapcell' }, x.reason), h('td', {}, x.policy || '—'), h('td', {}, x.by), h('td', {}, fmt(x.at)), h('td', {}, fmt(x.ends_at)))]),
          x.report_id ? h('div', { style: 'margin-top:6px' }, h('a', { onclick: () => go('#/report/' + x.report_id) }, `Open the original report ${x.report_code} and its evidence →`)) : null),
        box('📚 Previous appeals by this player', a.previous.length ? table(['ID', 'Status', 'When'], a.previous.map((p) => h('tr', {}, h('td', {}, p.code), h('td', {}, st(p.status)), h('td', {}, fmt(p.at))))) : h('div', { class: 'mute' }, 'None.'))),
      h('div', { class: 'stack' }, open && can('appeals.review') ? box('⚖ Decide', note, h('div', { class: 'row2', style: 'margin-top:6px' },
        btn('Uphold', () => decide('upheld')), h('span', {}, btn('Reduce to', () => decide('reduced')), ' ', hrs), btn('Reverse', () => decide('reversed'), 'ok'), btn('Ask for info', () => decide('info_requested')), btn('Escalate', () => decide('escalated'), 'dan')))
        : box('✔ Decision', h('div', {}, st(a.status), ` by ${a.reviewer_name} · ${fmt(a.decided_at)}`), h('div', { class: 'wrapcell' }, a.decision_note || ''))))]);
  }
  async function events() {
    layout('events', null, loading());
    const d = await rpc('staff_events');
    const local = (t) => t ? new Date(new Date(t).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    const edit = async (e) => {
      const a = await ask(e ? 'Edit event' : 'New event', [{ name: 'name', label: 'Name', required: true, value: e?.name }, { name: 'desc', label: 'Description', type: 'textarea', value: e?.description },
        { name: 'room', label: 'Room (players must be there to claim)', type: 'select', options: [['', 'Anywhere'], ...d.rooms.map((r) => [r.id, r.name])], value: e?.room_id ?? '' },
        { name: 'start', label: 'Starts', type: 'datetime-local', required: true, value: local(e?.starts_at) }, { name: 'end', label: 'Ends', type: 'datetime-local', required: true, value: local(e?.ends_at) },
        { name: 'item', label: 'Reward item', type: 'select', options: [['', 'None'], ...d.items.map((i) => [i.id, i.name])], value: e?.reward_item ?? '' },
        { name: 'coins', label: 'Reward coins (0–5000)', type: 'number', value: e?.reward_coins ?? 100 }, { name: 'pub', label: 'Published', type: 'select', options: [['false', 'Draft (hidden)'], ['true', 'Published']], value: String(e?.published ?? false) }], 'Save');
      if (!a) return;
      await run(() => rpc('staff_event_save', { p_id: e?.id ?? null, p_name: a.name, p_desc: a.desc, p_room: a.room, p_start: new Date(a.start).toISOString(), p_end: new Date(a.end).toISOString(), p_item: a.item, p_coins: Number(a.coins) || 0, p_published: a.pub === 'true' }), 'Event saved'); route();
    };
    const now = Date.now();
    layout('events', null, [...page('Live ops', 'Events', can('events.manage') ? h('span', { style: 'margin-left:auto' }, btn('+ New event', () => edit(null), 'pri')) : null),
      box('📅 Calendar', d.events.length ? table(['Event', 'When', 'Room', 'Reward', 'State', 'Claims', ''], d.events.map((e) => h('tr', {}, h('td', {}, h('b', {}, e.name), h('div', { class: 'small mute' }, e.description)), h('td', {}, `${fmt(e.starts_at)} → ${fmt(e.ends_at)}`), h('td', {}, e.room_id || 'Anywhere'),
        h('td', {}, [e.reward_coins ? e.reward_coins + ' coins' : '', e.reward_item || ''].filter(Boolean).join(' + ') || '—'),
        h('td', {}, !e.published ? tag('draft', 't-gry') : now < new Date(e.starts_at) ? tag('scheduled', 't-blu') : now > new Date(e.ends_at) ? tag('ended', 't-gry') : tag('LIVE', 't-grn')), h('td', {}, e.claims), h('td', {}, can('events.manage') ? btn('Edit', () => edit(e)) : null)))) : h('div', { class: 'mute' }, 'No events yet.'))]);
  }
  async function analytics(days = 14) {
    layout('analytics', null, loading());
    const a = await rpc('staff_analytics', { p_days: Number(days) });
    const max = (k) => Math.max(1, ...a.daily.map((d) => d[k]));
    const bars = (k, color) => h('div', { style: 'display:flex;align-items:flex-end;gap:3px;height:90px;border-bottom:1px solid #9FB1C9' }, a.daily.map((d) => h('div', { title: `${d.day}: ${d[k]}`, style: `flex:1;background:${color};height:${Math.round((d[k] / max(k)) * 86) + 2}px` })));
    const chart = (title, k, color) => box(`📈 ${title} · total ${a.daily.reduce((s, d) => s + d[k], 0)}`, bars(k, color), h('div', { class: 'small mute', style: 'display:flex;justify-content:space-between' }, h('span', {}, a.from), h('span', {}, a.to)));
    const kv = (title, obj) => box(title, Object.keys(obj || {}).length ? table(['Name', 'Count'], Object.entries(obj).sort((x, y) => y[1] - x[1]).map(([k, v]) => h('tr', {}, h('td', {}, k.replace(/_/g, ' ')), h('td', {}, v)))) : h('div', { class: 'mute' }, 'No data in this range.'));
    const range = sel([['7', 'Last 7 days'], ['14', 'Last 14 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']], String(days)); range.onchange = () => go('#/analytics/' + range.value);
    layout('analytics', null, [...page('Reports', 'Analytics', h('span', { style: 'margin-left:auto' }, range)), h('div', { class: 'small mute' }, `Real database numbers from ${a.from} to ${a.to}. "Active" = chatted, earned/spent coins or played a minigame that day.`),
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px' }, chart('Daily active players', 'active', '#3F7CC0'), chart('New players', 'signups', '#3D9233'), chart('Minigames played', 'games', '#8B5CF6'),
        chart('Coins created', 'coins_in', '#E0A12B'), chart('Coins spent', 'coins_out', '#C0372E'), chart('Trades completed', 'trades', '#14B8A6'),
        chart('Reports received', 'reports', '#D23B2F'), chart('Reports closed', 'reports_closed', '#2C6E24'), chart('Tickets opened', 'tickets', '#1A55A8')),
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px' },
        box('🛟 Support', table(['Measure', 'Value'], [['Avg first reply', (a.support.avg_first_reply_h ?? '—') + ' h'], ['Avg time to resolve', (a.support.avg_resolve_h ?? '—') + ' h'], ['Satisfaction (1–5)', a.support.csat ?? '—'], ['Player follow-ups', a.support.reopened]].map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v))))),
        box('⚖ Appeals', table(['Measure', 'Value'], [['Submitted', a.appeals.submitted], ['Overturned or reduced', a.appeals.overturned]].map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v))))),
        box('🪙 Economy now', table(['Measure', 'Value'], [['Coins held by players', a.economy.total_coins ?? 0], ['Items in circulation', a.economy.items_in_circulation]].map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v))))),
        kv('✉ Ticket categories', a.ticket_categories), kv('⚑ Report categories', a.report_categories), kv('🔨 Moderation actions', a.action_kinds),
        kv('🪙 Where coins come from', a.coin_sources), kv('🗺 Busiest rooms (chat)', a.popular_rooms), kv('💎 Items by rarity', a.economy.rarity))]);
  }
  async function aiPage() {
    layout('ai', null, loading());
    const [cfg, log] = await Promise.all([rpc('staff_ai_settings'), rpc('staff_ai_log')]);
    const en = sel([['true', 'On'], ['false', 'Off (emergency switch)']], String(cfg.enabled));
    const model = h('input', { class: 'fieldx', value: cfg.model }); const mt = h('input', { class: 'fieldx', type: 'number', value: cfg.max_tokens, style: 'width:90px' });
    layout('ai', null, [...page('Admin', 'AI support assistant'),
      box('⚙ Settings', h('div', { class: 'small', style: 'margin-bottom:6px' }, 'The assistant only suggests: summaries, priority, missing info, quick actions and a draft reply. A human always presses the buttons. The OpenRouter key lives in Supabase (Edge Functions → Secrets → OPENROUTER_API_KEY), never in this site.'),
        table(['Setting', 'Value'], [h('tr', {}, h('td', {}, 'Assistant'), h('td', {}, en)), h('tr', {}, h('td', {}, 'Model (OpenRouter id)'), h('td', {}, model)), h('tr', {}, h('td', {}, 'Max reply tokens'), h('td', {}, mt))]),
        h('div', { style: 'margin-top:6px' }, btn('Save', async () => { await run(() => rpc('staff_ai_settings_save', { p: { enabled: en.value === 'true', model: model.value.trim(), max_tokens: Number(mt.value) } }), 'Saved'); route(); }, 'pri'))),
      box('📜 AI action log (last 100)', log.length ? table(['When', 'Staff', 'Ticket', 'Tool', 'Records read', 'Model', 'Approval', 'Outcome'], log.map((l) => h('tr', {}, h('td', {}, fmt(l.at)), h('td', {}, l.who), h('td', {}, l.ticket || '—'), h('td', {}, l.tool), h('td', {}, (l.records || []).join(', ')), h('td', {}, l.model), h('td', {}, l.approval), h('td', {}, l.outcome)))) : h('div', { class: 'mute' }, 'Not used yet.'))]);
  }
  async function roles() {
    const [r, grants] = await Promise.all([rpc('staff_roster'), rpc('staff_temp_grants')]);
    const edit = can('staff.manage');
    const myRank = r.roles.find((x) => x.id === ME.role)?.rank ?? 0;
    const cell = (role, p) => {
      const on = role.perms.includes(p.id);
      if (!edit || role.id === 'owner' || role.rank >= myRank) return h('td', { style: 'text-align:center' }, on ? '✔' : '');
      const cb = h('input', { type: 'checkbox', checked: on, onchange: async () => { try { await run(() => rpc('staff_set_role_perm', { p_role: role.id, p_perm: p.id, p_on: cb.checked }), 'Saved'); } catch { cb.checked = !cb.checked; } } });
      return h('td', { style: 'text-align:center' }, cb);
    };
    layout('roles', null, [...page('Admin', 'Roles and permissions'), h('div', { class: 'small mute' }, edit ? 'Tick boxes to change a role. You can only edit roles below your own and only hand out permissions you have. Every change is audited.' : 'Read-only: you need the "staff.manage" permission to edit.'),
      box('🔑 Permission matrix', table(['Permission', ...r.roles.map((x) => x.name)], r.permissions.map((p) => h('tr', {}, h('td', { title: p.description }, p.id, h('div', { class: 'small mute' }, p.description)), r.roles.map((x) => cell(x, p)))))),
      h('div', { class: 'cols', style: 'grid-template-columns:1fr 1fr' },
        box('👥 Staff members', table(['Name', 'Role', 'Active', ''], r.staff.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, s.role), h('td', {}, s.active ? 'yes' : 'no'), h('td', {}, edit && s.user_id !== ME.user_id ? btn('Edit', () => member(s)) : null)))),
          edit ? h('div', { style: 'margin-top:6px' }, btn('+ Add staff member', () => member(null), 'pri')) : null),
        box('⏳ Temporary permissions', grants.length ? table(['Who', 'Permission', 'Expires', 'By', 'Why'], grants.map((g) => h('tr', {}, h('td', {}, g.who), h('td', {}, g.perm), h('td', {}, fmt(g.expires_at)), h('td', {}, g.by), h('td', {}, g.reason)))) : h('div', { class: 'mute' }, 'None active.'),
          edit ? h('div', { style: 'margin-top:6px' }, btn('+ Grant for a few hours', async () => { const a = await ask('Temporary permission', [{ name: 'u', label: 'Staff username', required: true }, { name: 'p', label: 'Permission', type: 'select', options: r.permissions.filter((p) => ME.perms.includes(p.id)).map((p) => [p.id, p.id]) }, { name: 'hrs', label: 'Hours (1–168)', type: 'number', value: 24, required: true }, { name: 'why', label: 'Reason', type: 'textarea', required: true }], 'Grant'); if (a) { await run(() => rpc('staff_temp_grant', { p_username: a.u, p_perm: a.p, p_hours: Number(a.hrs), p_reason: a.why }), 'Granted'); route(); } })) : null))]);
    async function member(s) {
      const a = await ask(s ? `Edit ${s.name}` : 'Add staff member', [{ name: 'u', label: 'Their Pip username', required: true, value: s ? '' : '' }, { name: 'd', label: 'Display name shown to players', value: s?.name }, { name: 'role', label: 'Role', type: 'select', options: r.roles.filter((x) => x.rank < myRank).map((x) => [x.id, x.name]), value: s?.role }, { name: 'active', label: 'Active', type: 'select', options: [['true', 'Active'], ['false', 'Deactivated']], value: String(s?.active ?? true) }], 'Save');
      if (a) { await run(() => rpc('staff_upsert_member', { p_username: a.u, p_role: a.role, p_display: a.d, p_active: a.active === 'true' }), 'Saved'); route(); }
    }
  }

  // ================= Live watch + ops =================
  let ROOMS = null;
  const imgCache = {};
  const img = (src) => imgCache[src] || (imgCache[src] = Object.assign(new Image(), { src }));
  let watchCleanup = null;
  async function watch(uid) {
    watchCleanup?.();
    const a = await ask('Watch this player live', [{ name: 'reason', label: 'Reason (saved to the audit log), e.g. report R-2202', type: 'textarea', required: true }], 'Start watching');
    if (!a) return history.back();
    ROOMS = ROOMS || await fetch('assets/rooms.json').then((r) => r.json());
    const info = await rpc('staff_spectate_start', { p_user: uid, p_reason: a.reason });
    const cv = h('canvas', { width: 1280, height: 720, style: 'width:100%;border:1px solid #9FB1C9;background:#DDEBF6' });
    const ctx = cv.getContext('2d');
    const status = h('div', { class: 'small' });
    const chatT = h('tbody');
    const players = new Map(); // id -> {x,y,tx,ty,name,color,items}
    let room = info.room, ch = null, rec = null, chunks = [], alive = true;
    const looks = async (ids) => { const need = ids.filter((i) => !players.get(i)?.name); if (!need.length) return; const { data } = await sb.rpc('get_avatars', { p_ids: need }); (data || []).forEach((l) => Object.assign(players.get(l.id) || {}, { name: l.username, color: l.color, items: l.items })); };
    async function join(r) {
      if (ch) await sb.removeChannel(ch);
      players.clear(); room = r; chatT.replaceChildren();
      if (!r) { status.textContent = 'Player has no room yet (never joined).'; return; }
      ch = sb.channel('room:' + r, { config: { presence: { key: 'staff-observer-' + ME.user_id } } }); // observer never calls track(), so players do not see it
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState(); const ids = Object.keys(st).filter((k) => !k.startsWith('staff-observer'));
        for (const id of ids) if (!players.has(id)) { const p = st[id][0] || {}; players.set(id, { x: p.x ?? 640, y: p.y ?? 600, tx: p.x ?? 640, ty: p.y ?? 600 }); }
        for (const id of [...players.keys()]) if (!ids.includes(id)) players.delete(id);
        looks(ids);
        status.replaceChildren(`Room: ${ROOMS[r]?.name || r} · ${ids.length} player(s) · `, ids.includes(uid) ? tag('target here', 't-grn') : tag('target not in this room', 't-yel'));
      });
      ch.on('broadcast', { event: 'move' }, ({ payload }) => { const p = players.get(payload.id); if (p) { p.tx = payload.x; p.ty = payload.y; } });
      ch.on('broadcast', { event: 'look' }, ({ payload }) => { const p = players.get(payload.id); if (p) { p.name = null; looks([payload.id]); } });
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: 'room_id=eq.' + r }, ({ new: m }) => {
        const p = players.get(m.user_id); if (p) { p.say = m.body; p.sayT = Date.now(); }
        chatT.prepend(h('tr', { class: m.user_id === uid ? 'hl' : '' }, h('td', {}, new Date(m.created_at).toLocaleTimeString()), h('td', {}, p?.name || '?'), h('td', { class: 'wrapcell' }, m.body)));
      });
      ch.subscribe();
    }
    const COL = { sky: '#3B82F6', berry: '#E5484D', mint: '#22C55E', sunny: '#F5C518', grape: '#8B5CF6', bubblegum: '#F472B6', tangerine: '#F97316', lagoon: '#14B8A6', midnight: '#3A3D5C', cocoa: '#8B5E3C' };
    function draw() {
      if (!alive) return;
      const bg = room && img('assets/rooms/' + room + '.svg');
      if (bg?.complete && bg.naturalWidth) ctx.drawImage(bg, 0, 0, 1280, 720); else { ctx.fillStyle = '#DDEBF6'; ctx.fillRect(0, 0, 1280, 720); }
      const list = [...players.entries()].sort((a, b) => a[1].y - b[1].y);
      for (const [id, p] of list) {
        p.x += (p.tx - p.x) * 0.12; p.y += (p.ty - p.y) * 0.12;
        const body = img('assets/pips/' + (p.color || 'sky') + '_front.svg');
        if (body.complete && body.naturalWidth) ctx.drawImage(body, p.x - 50, p.y - 113, 100, 120);
        for (const it of p.items || []) { const im = img('assets/items/' + it + '.svg'); if (im.complete && im.naturalWidth) ctx.drawImage(im, p.x - 50, p.y - 113, 100, 120); }
        if (id === uid) { ctx.strokeStyle = '#E5484D'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(p.x, p.y, 58, 16, 0, 0, Math.PI * 2); ctx.stroke(); }
        ctx.font = 'bold 16px Verdana'; ctx.textAlign = 'center';
        const name = p.name || '…'; const w = ctx.measureText(name).width + 16;
        ctx.fillStyle = id === uid ? '#E5484D' : '#fff'; ctx.fillRect(p.x - w / 2, p.y + 8, w, 22); ctx.fillStyle = id === uid ? '#fff' : '#1E3A5F'; ctx.fillText(name, p.x, p.y + 25);
        if (p.say && Date.now() - p.sayT < 6500) { ctx.font = 'bold 15px Verdana'; const sw = Math.min(360, ctx.measureText(p.say).width + 20); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1E3A5F'; ctx.lineWidth = 2; ctx.fillRect(p.x - sw / 2, p.y - 160, sw, 28); ctx.strokeRect(p.x - sw / 2, p.y - 160, sw, 28); ctx.fillStyle = '#1E3A5F'; ctx.fillText(p.say.slice(0, 48), p.x, p.y - 140); }
      }
      ctx.fillStyle = 'rgba(30,58,95,.75)'; ctx.fillRect(0, 0, 1280, 30); ctx.fillStyle = '#fff'; ctx.font = 'bold 14px Verdana'; ctx.textAlign = 'left';
      ctx.fillText(`STAFF VIEW · ${ROOMS[room]?.name || room || '—'} · ${new Date().toLocaleTimeString()} · watched by ${ME.display_name}${rec ? ' · ● REC' : ''}`, 10, 20);
      requestAnimationFrame(draw);
    }
    // follow the player between rooms
    const follow = setInterval(async () => { const { data } = await sb.rpc('staff_where', { p_user: uid }); if (data?.room && data.room !== room) join(data.room); }, 5000);
    watchCleanup = () => { alive = false; clearInterval(follow); if (ch) sb.removeChannel(ch); rec?.stop(); watchCleanup = null; };
    window.addEventListener('hashchange', () => watchCleanup?.(), { once: true });
    const reasonQ = (t, extra = []) => ask(t, [...extra, { name: 'reason', label: 'Reason', type: 'textarea', required: true }]);
    const cmd = async (kind, extra) => { const x = await reasonQ(kind === 'move_room' ? 'Move player' : kind === 'message' ? 'Message player' : 'Disconnect player', extra); if (!x) return;
      await run(() => rpc('staff_session_command', { p_user: uid, p_kind: kind, p_room: x.room || (kind === 'move_room' ? 'town_square' : null), p_message: x.msg || null, p_reason: x.reason }), 'Sent'); };
    const download = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); };
    const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
    layout('users', null, [...page([h('a', { onclick: () => go('#/user/' + uid) }, info.username), ' » Live view'], `👁 Watching ${info.username}`, info.online ? tag('online', 't-grn') : tag('offline – showing last room', 't-gry')),
      h('div', { class: 'small mute' }, 'You see what any player in that public room can see: Pips, movement and public chat. You are invisible to players. This session, snapshots and recordings are written to the audit log.'),
      h('div', { class: 'cols', style: 'grid-template-columns:1fr 300px' },
        h('div', { class: 'stack' }, box('📺 Live room view', status, cv,
          h('div', { class: 'row2', style: 'margin-top:6px' },
            btn('📷 Snapshot', async () => { cv.toBlob((b) => download(b, `snowfall-${info.username}-${stamp()}.png`)); await rpc('staff_spectate_capture', { p_user: uid, p_kind: 'snapshot', p_room: room }); toast('Snapshot saved'); }),
            (() => { const b = btn('⏺ Record', async () => {
              if (rec) { rec.stop(); return; }
              if (!window.MediaRecorder) return toast('Recording is not supported in this browser', true);
              chunks = []; rec = new MediaRecorder(cv.captureStream(20), { mimeType: MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '' });
              rec.ondataavailable = (e) => chunks.push(e.data);
              rec.onstop = async () => { download(new Blob(chunks, { type: 'video/webm' }), `snowfall-${info.username}-${stamp()}.webm`); rec = null; b.textContent = '⏺ Record'; await rpc('staff_spectate_capture', { p_user: uid, p_kind: 'recording', p_room: room }); toast('Recording saved'); };
              rec.start(); b.textContent = '⏹ Stop recording';
            }); return b; })())),
          box('💬 Live public chat in this room', table(['Time', 'Player', 'Message'], []), h('div', { style: 'max-height:240px;overflow:auto' }, h('table', {}, chatT)))),
        h('div', { class: 'stack' }, box('🎮 Session controls',
          h('div', { class: 'small mute', style: 'margin-bottom:6px' }, 'The player sees what happened (e.g. "A moderator moved you"). Every command needs a reason.'),
          h('div', { class: 'row2' }, btn('Move to Town Square', () => cmd('move_room')),
            btn('Move to room…', () => cmd('move_room', [{ name: 'room', label: 'Room', type: 'select', options: Object.entries(ROOMS).map(([k, v]) => [k, v.name]) }])),
            btn('Send message', () => cmd('message', [{ name: 'msg', label: 'Message the player will see', type: 'textarea', required: true }])),
            can('mod.chat_restrict') ? btn('Restrict chat 1h', async () => { const x = await reasonQ('Restrict chat for 1 hour'); if (x) await run(() => rpc('staff_mod_action', { p_user: uid, p_kind: 'chat_restrict', p_hours: 1, p_reason: x.reason }), 'Chat restricted'); }) : null,
            can('account.security') ? btn('Disconnect', () => cmd('disconnect', [{ name: 'msg', label: 'Message shown to the player', value: 'A moderator ended your session.' }]), 'dan') : null,
            btn('Open profile', () => go('#/user/' + uid))))))]);
    join(room); draw();
  }

  async function ops() {
    const d = await rpc('staff_ops');
    const bTxt = h('input', { class: 'fieldx', placeholder: 'Message for everyone' });
    const kindSel = sel([['banner', 'Banner for everyone'], ['maintenance', 'Maintenance mode (kicks players out)'], ['room_closed', 'Close a room']], 'banner');
    const roomSel = sel(d.rooms.map((r) => [r.id, r.name]), d.rooms[0]?.id);
    const rate = d.chat_rate;
    const rb = h('input', { class: 'fieldx', type: 'number', value: rate.burst, style: 'width:60px' }), rw = h('input', { class: 'fieldx', type: 'number', value: rate.window_s, style: 'width:60px' }), rg = h('input', { class: 'fieldx', type: 'number', value: rate.min_gap_ms, style: 'width:80px' });
    layout('ops', null, [...page('Admin', 'Live operations', d.maintenance ? tag('MAINTENANCE ON', 't-red') : tag('Game open', 't-grn')),
      h('div', { class: 'cols', style: 'grid-template-columns:1fr 1fr' }, h('div', { class: 'stack' },
        box('📣 Announce', h('div', { class: 'row2' }, kindSel, roomSel), h('div', { style: 'margin:6px 0' }, bTxt),
          btn('Send', async () => { if (!bTxt.value.trim()) return toast('Write a message', true); if (kindSel.value === 'maintenance' && !confirm('Start maintenance? All players (not staff) are moved out and blocked until you end it.')) return;
            await run(() => rpc('staff_announce', { p_kind: kindSel.value, p_message: bTxt.value, p_room: kindSel.value === 'room_closed' ? roomSel.value : null }), 'Sent live'); route(); }, 'pri')),
        box('📜 Recent announcements', d.announcements.length ? table(['When', 'Type', 'Message', 'By', ''], d.announcements.map((a) => h('tr', {}, h('td', {}, fmt(a.at)), h('td', {}, a.kind.replace('_', ' ') + (a.room ? ` (${a.room})` : '')), h('td', { class: 'wrapcell' }, a.message), h('td', {}, a.by),
          h('td', {}, a.active ? btn('End', async () => { await run(() => rpc('staff_announce_end', { p_id: a.id }), 'Ended'); route(); }) : tag('ended', 't-gry'))))) : h('div', { class: 'mute' }, 'None yet.')),
        box('🗺 Rooms', table(['Room', 'Capacity', 'State'], d.rooms.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.capacity), h('td', {}, r.enabled ? tag('open', 't-grn') : tag('closed', 't-red'))))), h('div', { class: 'small mute', style: 'margin-top:4px' }, 'Close a room with Announce → "Close a room". End that announcement to reopen it.'))),
      h('div', { class: 'stack' },
        box('🧹 Chat filter', h('div', { class: 'small mute' }, '"mask" hides the word with ***; "block" stops the message and logs it.'),
          table(['Word or phrase', 'Action', 'Severity', ''], d.filter.map((f) => h('tr', {}, h('td', {}, f.term), h('td', {}, f.action), h('td', {}, f.severity), h('td', {}, btn('Remove', async () => { await run(() => rpc('staff_filter_set', { p_term: f.term, p_action: f.action, p_severity: f.severity, p_delete: true }), 'Removed'); route(); }))))),
          h('div', { style: 'margin-top:6px' }, btn('+ Add word', async () => { const a = await ask('Add to chat filter', [{ name: 't', label: 'Word or phrase', required: true }, { name: 'a', label: 'Action', type: 'select', options: [['mask', 'Mask'], ['block', 'Block']] }, { name: 's', label: 'Severity 1–3', type: 'number', value: 1 }], 'Add'); if (a) { await run(() => rpc('staff_filter_set', { p_term: a.t, p_action: a.a, p_severity: Number(a.s) }), 'Added'); route(); } }))),
        box('⏱ Chat rate limit', h('div', { class: 'row2' }, 'Max', rb, 'messages per', rw, 'seconds, at least', rg, 'ms apart'), h('div', { style: 'margin-top:6px' }, btn('Save', async () => { await run(() => rpc('staff_chat_rate_set', { p_burst: Number(rb.value), p_window: Number(rw.value), p_gap: Number(rg.value) }), 'Saved'); }, 'pri')))))]);
  }

  // live staff presence (who is online and on which page)
  let staffCh = null; const staffBox = h('div', { class: 'small', style: 'line-height:1.8' }, 'Connecting…');
  function staffPresence() {
    if (staffCh) { staffCh.track({ name: ME.display_name, page: location.hash || '#/dashboard', at: Date.now() }); return; }
    staffCh = sb.channel('staff-presence', { config: { presence: { key: ME.user_id } } });
    staffCh.on('presence', { event: 'sync' }, () => { const st = staffCh.presenceState(); staffBox.replaceChildren(...Object.values(st).map((v) => { const p = v[0]; return h('div', {}, '● ', h('b', {}, p.name), ' – ', h('span', { class: 'mute' }, (p.page || '').replace('#/', '') || 'dashboard')); })); });
    staffCh.subscribe((s) => { if (s === 'SUBSCRIBED') staffPresence(); });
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
        case 'cases': return await cases();
        case 'case': return await caseView(p2);
        case 'appeals': return await appeals(p2 || 'open');
        case 'appeal': return await appealView(p2);
        case 'events': return await events();
        case 'analytics': return await analytics(p2 || 14);
        case 'ai': return await aiPage();
        case 'watch': return await watch(p2);
        case 'ops': return await ops();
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
    window.addEventListener('hashchange', () => { route(); staffPresence(); });
    route(); staffPresence();
  }
  start();
})();
