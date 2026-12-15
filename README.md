# Project Snowfall

An original, cozy multiplayer virtual world for Android, inspired by classic social games — with its own characters (Pips), places, items and art.

| Part | Where | Tech |
|---|---|---|
| Game app (players) | `app/` | Phaser 3 + TypeScript, packaged as an Android APK with Capacitor |
| Backend | `supabase/` | Supabase: Postgres, Auth, Realtime. All coins, items, trades and moderation are checked on the server |
| Staff website | `staff/` | Static site for InfinityFree; talks to Supabase with staff logins; permissions enforced in the database |
| Art | `tools/` | Python scripts that draw every Pip, item and room as SVG |

## Getting the APK
Every push to `main` builds the app on GitHub. Open the repo's **Releases** on your phone and tap the newest `Snowfall-build-N.apk`.

## Setup notes
* Supabase project: `snowfall` (`qkvpjjghihvnbebzrljy`). Migrations live in `supabase/migrations` and have already been applied.
* For quick testing, turn **off** “Confirm email” in Supabase → Authentication → Sign In / Providers → Email. Turn it back on after adding Gmail SMTP (Authentication → Emails → SMTP settings).
* The publishable key in `app/src/supabase.ts` is meant to be public. Never put the service-role key in the app or the staff site.

## Developing
```
cd app && npm install && npm run dev
python3 tools/gen_sprites.py   # redraw Pips and items
python3 tools/gen_rooms.py     # redraw rooms
```

## Known limits
* Movement is shared player-to-player through Supabase Realtime, so positions are not server-checked (they can't earn anything). Coins, items, trades, chat and rewards are all server-checked.
* Phase status is tracked in `docs/ROADMAP.md`.

## AI support assistant
Edge Function `supabase/functions/support-ai` (deployed). Add your key in Supabase → Edge Functions → Secrets as `OPENROUTER_API_KEY`.
Turn it on/off and pick the model in the staff site's **AI** tab. It only suggests; staff press every button. Every use is logged.

## Bug error logs
The app keeps the last 60 errors/warnings (crashes, failed server calls, console errors). When a player opens a **Bug report** or
**Technical issue** ticket, the log and device info are attached (they can untick it). Staff see it on the ticket as "Player's error log".
