# EMARNI v10 Upgrade Notes

## Summary

Production-oriented upgrade of the EMARNI messaging and social platform: Realtime Database-only media architecture plus a complete Master Admin Dashboard at `admin.html`. Existing features, data paths and the live GitHub Pages deployment are preserved; nothing requires a build step.

## What changed

### Removed
- All Firebase Cloud Storage imports and upload/download/delete calls from application code.
- The obsolete `abid@gmail.com` administrator reference in security rules.
- Old monolithic root `admin.js` (replaced by modular `admin/` modules).

### Added
- `admin.html` + `admin.css` + modular dashboard (`admin/main.js`, `admin/ui.js`, `admin/data.js`, `admin/charts.js`, 19 section modules).
- Admin services in `firebase.js`: presence, audit log, moderation states, admin post/group/adoption/ad actions, call history, admin notifications, settings and theme records, guarded diagnostics.
- RTDB media records (`mediaLibrary/<uid>/<key>`) with compression, size caps and type validation; legacy URL references stay readable and are never deleted.
- Security rules for `admins`, `moderation`, `presence`, `mediaLibrary`, `callHistory`, `notifications`, `userNotifications`, `adminSettings`, `adminThemes`, `adminAudit`.
- Four selectable themes: Weather Adaptive, White & Red, Black & Red, Slate & Crimson.
- Documentation under `docs/` (setup, security, migration, media, themes, deployment, testing).

### Preserved
- Auth, friends, private/group chats, feed posts, likes, comments, adoption listings, advertisement requests, WebRTC calls and whiteboard, weather atmosphere, sounds, notifications and existing database paths.
- Backward-compatible wrappers (`uploadFile`, `deleteFile`) and preference migration from `emarni-prefs-v2` to `emarni-prefs-v3`.

## Deployment order

1. Back up the database (Console export).
2. Replace files with this package; publish `database.rules.json`.
3. Provision `infochat@emarni.com` and `admins/<uid> = true` (`docs/ADMIN_SETUP.md`).
4. Disable the Storage bucket; do not delete legacy hosted media until reviewed.
5. Hard refresh, run `docs/TESTING_REPORT.md` live checklist, then promote.

## Files replaced / added (quick map)

- Replaced: `firebase.js`, `index.html`, `style.css`, `app.js`, `chat.js`, `feed.js`, `postbox.js`, `profile.js`, `market.js`, `settings.js`, `prefs.js`, `environment.js`, `call.js`, `notify.js`, `media.js`, `ui.js`, `database.rules.json`, `admin.html`.
- Added: `admin.css`, `admin/main.js`, `admin/ui.js`, `admin/data.js`, `admin/charts.js`, `admin/sections/*.js`, `docs/*.md`, this file.
- Unchanged: `board.js`, `brand.js`, `calc.js`, `envcore.js`, `ringtone.js`, `soundcore.js`, `sounds.js`, `sw.js`, `icons.js` (extended with a few icons), `people.js`, `people` helpers and legacy `monitor.js`.
