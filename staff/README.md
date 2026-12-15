# Snowfall Staff Control Panel (InfinityFree)

Plain HTML/CSS/JS. No PHP or database on InfinityFree is needed: the panel signs in to Supabase and every action runs a database
function that checks the staff member's role, so a player who finds this page still cannot do anything.

## Put it online
1. In InfinityFree, open your site's **File Manager** (or FTP) and upload `index.html`, `app.js`, `config.js`, `retro.css` into `htdocs/`.
2. Or add GitHub secrets `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD` and the "Deploy staff site" workflow uploads it on every change.

## Staff accounts
Staff log in with their normal Snowfall account. Someone becomes staff when a row is added to the `staff` table
(the Owner can ask Claude, or run in Supabase SQL: `insert into staff(user_id, role_id, display_name) select id, 'moderator', 'Name' from profiles where username = 'TheirPip';`).
Roles: owner, admin, senior_mod, moderator, junior_mod, support_manager, support_agent, event_manager, economy_manager, developer.
