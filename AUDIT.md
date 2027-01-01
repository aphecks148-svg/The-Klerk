# iKON-BOT v25-Ultra- — source audit

Audit of `https://github.com/aphecks148-svg/iKON-BOT-v25-Ultra-`
(commit `f5488b0`, 2026-12-31).

This is a **Facebook Messenger** bot, not WhatsApp. It uses `ws3-fca` with
Facebook session cookies (`APPSTATE`). Nothing in this repository can be attached
to WhatsApp without a new connection/adapter layer.

## 1. Size and shape

- ~83,490 lines total.
- 12 command modules: `commands/cmds_1.js` … `cmds_12.js`.
- 502 registered commands, 788 aliases, 0 exact command-name or alias conflicts.
- 12 command categories.
- Runtime: Node 22, CommonJS, MongoDB/Mongoose, Express, `ws3-fca`,
  `@napi-rs/canvas`, Groq, `axios`, `dotenv`.
- Entry point: `index.js` -> `ws3-fca.js` (engine, login, routing, permissions,
  cooldowns, group toggles, startup cron-ish jobs).

The README is stale: it says 420 commands and 12 modules, while the live registry
loads 502. It also describes `cmds_1..cmds_12` as modules 1–12, but `cmds_11.js`
is labelled “MODULE 12 — BUSINESS” and `cmds_12.js` is owner-only economy admin.

## 2. Actual command inventory

| Module | Commands | Categories present |
|---|---:|---|
| cmds_1 | 38 | system |
| cmds_2 | 69 | economy, business, system, group, fun |
| cmds_3 | 46 | rpg |
| cmds_4 | 60 | pets |
| cmds_5 | 40 | games |
| cmds_6 | 45 | group |
| cmds_7 | 45 | gta, business |
| cmds_8 | 25 | downloader |
| cmds_9 | 28 | fun |
| cmds_10 | 69 | farming |
| cmds_11 | 31 | business |
| cmds_12 | 6 | admin |
| **Total** | **502** | |

Category counts: system 42, economy 38, business 55, group 47, fun 30, rpg 46,
pets 60, games 40, gta 44, downloader 25, farming 69, admin 6.

### Working / verified

- The loader loads all 502 commands and 788 aliases with no duplicate names or
  aliases.
- `bot/test.js` passed 71 checks at the last output before the run was stopped
  (it had gone quiet for minutes and was hung); 10 failures were observed in
  that output. Those include the join/goodbye announcement failures and a social
  card PNG check that is likely environmental because the optional canvas binary
  was missing (`npm install --ignore-scripts`). The suite must be re-run to a
  clean finish before those are called product defects.
- `bot/e2e.js` passes the core chain, error boundary, permission refusal, spam
  silence in groups, attachment handling, and several group gate cases.
- Shared inventory durability round-trips through `bot/inventoryService.js`.
- Placeholder names (“Facebook User”) are rejected in profile/card paths.
- `bot/world.js` centralizes XP, titles, and some achievement/pet mission logic.
- `bot/difficulty.js` makes one roll per attempt and caps success at 5%–95%.
- `bot/economy.js` is the intended single money path and has a ledger model.
- `bot/quests.js` defines daily/weekly/monthly quest lists and baseline progress.

### Incomplete / broken / stale

1. **`!ping` is not a command.** The registry has `ping2` (aliases `latency`,
   `p`). `bot/e2e.js` repeatedly invokes `!ping` and expects an “I am breathing”
   reply. That stale expectation causes most of the 12 e2e failures. This is a
   test/command naming mismatch, not necessarily a product bug — but the shipped
   e2e cannot pass as written.
2. **Core test failures observed:** a group join produced 0 messages instead of
   2; the default welcome line announced 0; a member removed by the bot still
   received a goodbye; a social card did not render a real PNG. The PNG failure
   is likely environmental (`npm install --ignore-scripts` left the optional
   canvas binary missing), while the join/goodbye failures need a final run with
   dependencies installed correctly and MongoDB behavior isolated.
3. **`bot/check.js` fails on `farmtoolbuy`: no hint.** `bot/audit.js` reports
   6 descriptions with no emoji (`remove`, `invslot`, `mute`, `unmute`, `afk`,
   `back`) plus the missing hint. These are presentation defects, not broken
   gameplay.
4. **No central marketplace.** There is no `market`, `marketsearch`,
   `marketcategory`, `marketitem`, `buy` central checkout, or `trade` marketplace
   command. Instead there are many local shops: `shop` (black market),
   `petshop`/`petbuy`/`petsell`, `farmshop`/`farmbuy`/`farmsell`,
   `huntshop`/`huntbuy`/`huntsell`, `mineshop`/`minebuy`/`minesell`,
   `fishshop`/`fishbuy`/`fishsell`, `gtacarshop`/`gtabuycar`,
   `gtachopshop`/`gtabuyweapon`, and more. `buy`/`sell` are local black-market
   inventory commands. This directly conflicts with the requested one-marketplace
   design.
5. **Quest engine is not reliably wired.** `bot/quests.js` has duplicate IDs
   (`d_life` twice, `w_life` twice, `m_life` twice), references stats that do
   not exist on `User` (e.g. `rpg.stats.fishCount`, `mineCount`, `huntCount`,
   `petWins`, `triviaWins`, `gambleCount`, `begCount`, `robCount`,
   `doubleCount`, `lifeUsed`, `equippedCount`, `pets.length`), exports
   `claimable` but no claim/transaction function, and stores period state at
   `userDoc.quests`, which is **not declared in the User schema** (Mongoose
   strict mode can strip it). The same applies to `rpg.economyIncome`, used by
   `bot/economy.js` for daily/weekly caps. These are real persistence/wiring
   risks, not just cosmetic issues.
6. **Economy is not atomic or idempotent.** `addMoney`/`removeMoney` are
   read-modify-write on a loaded document; `transferMoney` debits before
   crediting and can lose funds if the credit fails; the ledger write is
   best-effort and `txRef()` is random rather than an idempotency key;
   `tryRemoveMoney` writes a partial debit when funds are short. The daily/weekly
   caps are helper functions, not enforced by the service. Income tracking is not
   called automatically by every reward path.
7. **Inventory has no catalog and no valuation.** `metaFor()` returns `{}` and
   `value()` always returns 0, so resale prices, rarity, purchase requirements,
   and product metadata are not centrally stored. Mutations are read-modify-write,
   not transactions; `add` does not reject negative quantities. Equipment slots,
   crafting recipes, and upgrade rules live in command files rather than one
   service.
8. **No dedicated models for the requested systems.** Only `User`, `Group`,
   `Inventory`, `Pet`, `Economy`, and `Boss` exist. There are no `Vehicle`,
   `Equipment`, `Card`, `Quest`, `Mission`, `Achievement`, `Business`,
   `Property`, `Investment`, or `Transaction` models. Vehicles live in
   `User.gta.cars`, business/property/investment/stocks/crypto are embedded in
   `User`, and quest/business/property state is partially embedded or runtime
   attached. This is workable at current scale but does not meet the requested
   model/service separation or the “one inventory, one marketplace” guarantee.
9. **Overlapping functionality.** Exact aliases do not conflict, but several
   commands answer the same need:
   - shops/purchasing: `shop`/`buy`/`sell` vs `petshop`/`petbuy`/`petsell` vs
     `farmshop`/`farmbuy`/`farmsell` vs `huntshop`/`huntbuy`/`huntsell` vs
     `mineshop`/`minebuy`/`minesell` vs `fishshop`/`fishbuy`/`fishesell` vs
     `gtacarshop`/`gtabuycar` vs `gtachopshop`/`gtabuyweapon`;
   - gambling: `economy.lottery`/`crate`/`coin` vs `games.gamble`/`dice`/`double`/
     `coinflip`/`slots`/`roulette`/`blackjack`/`crash`/`mines`/`wheel`;
   - work/income: `economy.crime`/`heist`/`rob`/`armoredtruck` vs
     `business.work`/`jobwork`/`career`/`salary` vs `gta.gtataxi`;
   - quests: `rpg.quest` (hourly mission) vs `system.quests` (boards) — possibly
     complementary, but the claim path is missing;
   - social: `fun.couple`/`marry`/`pair` vs `group.addfriends`;
   - AI/media: `downloader.ai`/`ask`/`ikon`/`translate` vs `fun` utilities.
   A consolidation pass is required before the new 15-category build.
10. **Transport is Facebook-only.** Commands receive `api`, `event` with
    `threadID`/`messageID`/`senderID`/`isGroup`, and call `reply`/`react`.
    Facebook-specific operations include `getUserInfo`, `getThreadInfo`
    (`adminIDs` objects), `sendMessage` reply threading, group leave/invite,
    and `APPSTATE` cookies. These must be replaced by a WhatsApp adapter; only
    the pure services and command content are reusable.

## 3. What is reusable

- `bot/world.js` — XP curve, titles, achievement definitions, pet mission logic
  (pure where possible; adapt to the new data model).
- `bot/difficulty.js` — one-roll-per-attempt principle, difficulty table,
  advantage caps, success floor/cap. Rework modifiers and make the “difficulty
  modifier” actually a penalty; currently it returns the base success chance.
- `bot/economy.js` — the intended API shape (`addMoney`, `removeMoney`,
  `transferMoney`, `processReward/Purchase/Sale`, ledger, income tracking). The
  concepts are reusable; the implementation must be replaced with atomic,
  idempotent, transaction-safe operations.
- `bot/inventoryService.js` — ownership/durability/fuel helpers are useful;
  add a catalog, valuation, atomic updates, equipment slots, and crafting.
- `bot/quests.js` — quest list structure and baseline progress idea; fix duplicate
  IDs, valid stat paths, add claim/transaction/idempotency, and declare state.
- `models/Pet.js`, `models/Group.js`, `models/Inventory.js` — large but useful
  domain fields (pet care/battle, group moderation/flood/poll, item durability).
  Adapt, do not copy blindly; the new models should be normalized and indexed.
- Command content: recipes, job tables, lore/docs, business/property catalogs,
  pet/vehicle/weapon definitions, and test patterns. Reuse as data, not as
  command handlers tied to Facebook.
- `bot/test.js` / `bot/e2e.js` — useful test harnesses, but the e2e must be
  corrected to the real command surface (`ping2`) and given a clean database or
  explicit stubs.

## 4. What is Facebook-specific and must not be copied

- `ws3-fca`, `APPSTATE` cookie jars, Facebook login/session refresh.
- `getUserInfo` / placeholder-name handling, `getThreadInfo` admin shapes,
  Facebook message IDs and reply threading, group leave/invite behavior, and
  Facebook-specific rate-limit/block behavior.
- The Facebook command contract (`api`, `event.threadID`, `event.messageID`,
  `reply` bound to a thread, `react` on a Facebook message).
- Any assumption that a numeric thread ID is a DM; the engine already handles
  this for Facebook, but WhatsApp JIDs differ (`@lid`/`@s.whatsapp.net`,
  groups `@g.us`).

## 5. Recommendation for iKON-WHATSAPP

Build a separate Node 20+ CommonJS app with:

1. A WhatsApp transport adapter (Baileys is the practical unofficial option;
   document that it is not the Meta Cloud API and carries account-restriction
   risk) isolated behind a neutral event/message interface.
2. One `Player`/profile model plus separate `Economy`/`Transaction`,
   `Inventory`/equipment, `Pet`, `Vehicle`, `Card`, `Quest`/`Mission`,
   `Achievement`, `Business`, `Property`, `Investment`, and `MarketplaceItem`/
   `MarketplaceStock` models, with unique indexes and atomic updates.
3. One economy service in integer minor units (or `Decimal128` if unbounded), one
   inventory service, one marketplace catalog/checkout, one difficulty/reward
   engine, one quest engine, and one idempotency/lock layer.
4. Exactly the 15 requested categories; business and property stay outside the
   marketplace.
5. Tests for money math, inventory ownership, concurrent purchases/claims,
   refunds, quest dedup, permission/cooldown behavior, and the adapter. Do not
   mark stages complete until those run.

Stage 1 of this new repo is the audit plus a WhatsApp transport skeleton. Gameplay
stages start only after the transport and core services are in place and tested.
