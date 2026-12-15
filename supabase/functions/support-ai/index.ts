// Snowfall support assistant. Staff-only. Suggests; never acts.
// Uses the caller's own login, so it can only read what that staff member is allowed to read.
// Secret needed (Supabase > Edge Functions > Secrets): OPENROUTER_API_KEY
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const QUICK_ACTIONS = ["Inspect inventory", "Find missing item", "Ownership history", "Open trade", "Trade history", "Freeze item", "Security history",
  "Send password reset", "Revoke sessions", "Open report", "Escalate", "Request evidence", "Send notification", "Resolve ticket"];
const KB = `KB-1 Account safety: staff never ask for passwords. Hacked accounts: revoke sessions, send password reset, check security history.
KB-7 Missing items: check ownership history first; items only move by shop, trade, event or staff action, all logged.
KB-14 Trade scams: "put yours in first" is a known scam line. Freeze the item as an evidence hold, link the report, moderators decide punishment; support can request a reversal.
KB-20 Missing coins: check the coin ledger; minigames have a daily coin cap.
KB-31 Bugs: thank the player, read the attached error log, tag the ticket "bug", and escalate crashes that repeat.
KB-40 Appeals: players appeal from Help > My actions. Another staff member must review.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: me } = await sb.rpc("staff_me");
    if (!me) return json({ error: "Staff only" }, 403);
    const { data: cfg } = await sb.rpc("staff_ai_settings");
    if (!cfg?.enabled) return json({ error: "The AI assistant is turned off in AI settings." }, 503);
    const key = Deno.env.get("OPENROUTER_API_KEY");
    if (!key) return json({ error: "AI is not set up yet: add OPENROUTER_API_KEY under Supabase > Edge Functions > Secrets." }, 503);

    const { ticket_id } = await req.json();
    const { data: t, error } = await sb.rpc("staff_ticket", { p_id: ticket_id });
    if (error) return json({ error: error.message }, 403);
    const convo = (t.messages as any[]).map((m) => `${m.internal ? "[INTERNAL] " : ""}${m.staff ? "STAFF" : "PLAYER"} ${m.name}: ${m.body}`).join("\n");
    const log = Array.isArray(t.client_log) && t.client_log.length ? `\nError log (last entries):\n${t.client_log.slice(-15).map((e: any) => `${e.t} ${e.type}: ${e.msg}`).join("\n")}` : "";
    const facts = `Ticket ${t.code} · category ${t.category} · priority ${t.priority} · status ${t.status} · player ${t.player} (joined ${t.player_info.created_at}, ${t.player_info.warnings} warnings, ${t.player_info.restrictions} active restrictions)` +
      `${t.trade_ref ? ` · trade ${t.trade_ref}` : ""}${t.report_ref ? ` · report ${t.report_ref}` : ""}${t.item_ref ? ` · item ${t.item_ref}` : ""}${t.device ? ` · device ${JSON.stringify(t.device)}` : ""}`;

    const system = `You help support agents of Snowfall, a kids-friendly online game. Use ONLY the facts given. Never invent trades, items, evidence or punishments. ` +
      `You cannot take actions; you only suggest. Reply with JSON: {"summary": string (2-3 sentences), "category": string, "priority": "low|normal|high|urgent", ` +
      `"missing_info": string[], "suggested_actions": string[] (choose only from: ${QUICK_ACTIONS.join(", ")}), "draft_reply": string (friendly, simple words, no promises you can't check), ` +
      `"escalate": boolean, "kb_refs": string[] (KB ids used)}.\nKnowledge base:\n${KB}`;
    const user = `${facts}\n\nConversation:\n${convo}${log}`;
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Snowfall Support" },
      body: JSON.stringify({ model: cfg.model, max_tokens: cfg.max_tokens, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    if (!r.ok) {
      const msg = `OpenRouter error ${r.status}`;
      await sb.rpc("staff_ai_log_add", { p_ticket: ticket_id, p_request: "assist", p_tool: "ticket_assist", p_records: [t.code], p_proposed: null, p_model: cfg.model, p_outcome: msg });
      return json({ error: msg }, 502);
    }
    const out = await r.json();
    let parsed: any;
    try { parsed = JSON.parse(out.choices?.[0]?.message?.content ?? "{}"); } catch { parsed = { summary: out.choices?.[0]?.message?.content ?? "" }; }
    parsed.suggested_actions = (parsed.suggested_actions ?? []).filter((a: string) => QUICK_ACTIONS.includes(a));
    const records = [t.code, t.trade_ref, t.report_ref, t.item_ref].filter(Boolean);
    await sb.rpc("staff_ai_log_add", { p_ticket: ticket_id, p_request: "assist", p_tool: "ticket_assist", p_records: records, p_proposed: parsed, p_model: cfg.model, p_outcome: "suggestion shown" });
    return json({ ...parsed, model: cfg.model });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
