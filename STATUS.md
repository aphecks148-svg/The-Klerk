# iKON-WHATSAPP — Stage 1 audit and transport status

Source audited: `aphecks148-svg/iKON-BOT-v25-Ultra-` at `f5488b0`.
The source is a **Facebook Messenger** bot (`ws3-fca` + `APPSTATE`), not WhatsApp.
It is a substantial 502-command RPG/social bot, but it is not structured for a
second platform and lacks the one-marketplace/one-inventory guarantees.

See `AUDIT.md` for the full report, including the command/category table,
semantic overlaps, persistence risks, and what is reusable.

This repository now contains the Stage 1 transport skeleton:

- Baileys connection lifecycle with reconnect and pairing QR.
- Neutral adapter/events so gameplay does not depend on Baileys shapes.
- Text/reaction/media helpers and numbered-menu fallback.
- Express health endpoints.
- Redacted logger and error boundaries.
- `node:test` suite with fake sockets (no WhatsApp/Meta calls).

## Not implemented yet

Database, models, central economy, inventory, marketplace, quests, business,
property, commands, permissions/cooldowns beyond transport, and the 15-category
registry are Stage 2+. They must be implemented and tested, not stubbed as
finished features.
