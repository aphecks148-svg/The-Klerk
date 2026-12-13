# Architecture — how The Klerk bot is structured, and why

## The one-sentence version

A layered modular monolith: **core framework** (no game logic) →
**services** (pure, testable game logic) → **commands** (thin adapters that
parse args, call one service, format the reply) → **engine** (ws3-fca wiring).
Every system — economy, pets, GTA, farming, hunting, fishing, mining, RPG,
games, social — reads and writes **one shared player state**, so earning in
one system spends in another. That shared core is what makes it feel like
one game instead of ten mini-games bolted together.

## Tree

```
The-Klerk/
├── index.js                  entry: store + loader + engine + server + login
├── config.js                 env-only config + economy tuning knobs
├── commands/                 ONE FILE PER DOMAIN (not cmds_1..10 monoliths)
│   ├── system.js             ping, help, uptime, id, profile (canvas card)
│   ├── economy.js            balance, daily, work, bank, pay, top, sell, inventory, buy
│   ├── pets.js               38 pet commands: care/needs, shop, breed/evolve/rebirth/fusion, arena/legend/contests, dex
│   ├── gta.js                job, crime, heist, race, bribe, buycar/buyweapon, garage
│   ├── games.js              slots, dice, coinflip, rps
│   ├── admin.js              setprefix, maintenance, disable/enable, ban/unban, kick
│   ├── ai.js                 ask, summarize (Groq, OpenAI-compatible)
│   ├── rpg.js                stats, battle, daily boss, heal
│   ├── social.js             gift, hug/kiss/slap/pat/poke, marry/divorce, bestie, couple
│   ├── farming.js            farm, plant, harvest, crops
│   ├── gathering.js          hunt, fish, mine  (one loop, three loot tables)
│   ├── quests.js             quests, claim, claimbonus (daily board UI)
│   └── tools.js              tools, upgrade (tool tier UI)
├── src/
│   ├── core/                 framework — zero game logic, fully unit-tested
│   │   ├── router.js         "!bank deposit 500" -> {name, args, rawArgs}
│   │   ├── loader.js         auto-discovers commands/*.js, rejects duplicates at boot
│   │   ├── cooldown.js       per-user per-command cooldowns (injectable clock)
│   │   ├── permissions.js    all < groupAdmin < owner
│   │   ├── helpers.js        money/bar/duration formatting, target resolution, ws3-fca io
│   │   └── store.js          the shared player/group state (JSON file, atomic writes)
│   ├── services/             ALL game logic lives here, pure + deterministic in tests
│   │   ├── economy.js        wallet, bank+interest, gems, XP/levels, energy, HP, daily, work
│   │   ├── items.js          price table, inventory, sell/sellall, hunt/fish/mine loot tables
│   │   ├── pets.js           advanced pet life: needs/sickness, traits/tricks, dex, breed/evolve/rebirth/fusion, arena/contests/legend, pet quests, shop items/costumes
│   │   ├── farming.js        crops, seed costs, grow timers, harvest (level = more plots)
│   │   ├── gathering.js      hunt/fish/mine loop: energy cost, loot, skill xp
│   │   ├── gta.js            jobs, crime/heist (wanted + jail), races, cars, weapons, bribe
│   │   ├── rpg.js            turn-based battles, daily boss, heal (weapon adds attack)
│   │   ├── games.js          slots/dice/coinflip/rps — stakes go through spendMoney
│   │   ├── social.js         gifts (same transfer path), marry/bestie, interactions
│   │   ├── ai.js             Groq chat via global fetch, key from env, friendly errors
│   │   ├── tools.js          rod/bow/pickaxe/hoe tiers — bonus-loot %, bought with the wallet
│   │   ├── quests.js         seeded daily board (3/day), bump() progress, claim + bonus chest
│   │   └── index.js          createServices(): binds rng + clock + tuning once (DI)
│   ├── cards.js              @napi-rs/canvas profile & pet cards (optional, text fallback)
│   ├── db/
│   │   └── models.js         Mongoose schemas mirroring the store shape (phase 2)
│   ├── engine.js             dispatcher + ws3-fca login/listen wiring
│   └── server.js             Express (or node:http fallback) /health for Render
└── test/                     core.test.js, services.test.js, dispatch.test.js (mock api)
```

## Request flow

```
Messenger event
  -> engine.handleEvent
       -> store.getUser / getGroup        (shared state, created on first sight)
       -> router.parseCommand(prefix)     (per-chat prefix wins over global)
       -> lookup command (name or alias)  -> banned? -> maintenance? -> disabled?
       -> permissions.can(...)            (ownerIds from env + cached group admins)
       -> cooldown check/set
       -> command.execute(ctx)            (thin: args -> ONE service call -> format text)
            -> ctx.svc.<service>.<fn>(user, ...)   (pure logic, rng/clock injected)
            -> reply / replyAttachment(card)      (helpers.makeIo, ws3-fca shaped)
       -> any thrown service error -> "⚠️ <message>" back to the chat
       -> store.saveSoon()                (debounced atomic JSON write)
```

## The shared core (why the systems interlock)

| Shared thing | Lives in | Used by |
|---|---|---|
| Wallet / bank / gems | `economy` (`spendMoney` is the only way cash leaves) | everything that costs or pays |
| XP + level | `economy.addXP` | work, crime, battles, farming, gathering |
| Energy (regen 2/min) | `economy.spendEnergy` | hunt/fish/mine, train, battle, jobs, crime |
| HP (persists, regens slowly) | `economy.maxHp/ensureHp` + `rpg.heal` | RPG battles, profile card |
| Inventory + prices | `items` (one `PRICES` table) | farm crops, hunt/fish/mine loot, pet food |
| Skills (hunt/fish/mine/farm/gta/rpg xp) | `economy.addSkillXp` | gathering, farming, gta, rpg, profile card |
| Tools (rod/bow/pickaxe/hoe tiers) | `tools.toolBonus` | gathering bonus loot, farming hoe yield, `!upgrade` cash sink |
| Daily quests (progress hooks in factory wrappers) | `quests.bump/claim` | every action feeds today's board; rewards pay via economy/items |
| Pets / farm plots / car / weapon / wanted / jail / partner | user doc fields | pets, farming, gta, rpg (weapon atk), social |

Consequences that fall out for free: crops sell into the same wallet that
buys seeds and cars; a GTA weapon raises RPG attack (`gta.weaponAtk`); farm
plots unlock with level; jail blocks crime/heist/race/jobs until it expires
or is bribed.

## Invariants the services guarantee (and tests pin down)

- Money never goes negative: all spending goes through `spendMoney`, which throws.
- Transfers conserve cash (gift/pay use the same `transfer`).
- Daily reward: once per UTC day, streak bonus, bank interest on the same tap.
- Farm harvest before `readyAt` is an error naming the remaining time.
- Energy-depleted gathering errors instead of free loot.
- Casino games: stake is spent first, payouts are exact multiples, bets capped.
- Jail: `assertFree` gates every GTA income action while `jailUntil > now`.

## Adding a new system (the recipe)

1. **Service first** — `src/services/<system>.js`: pure functions of
   `(user, args, {rng, now, tuning})`, throwing friendly Errors for rule
   violations. Reuse `economy`/`items` — never create a second wallet.
2. **Wire it** — add bound wrappers in `src/services/index.js` (`createServices`).
3. **Commands** — `commands/<system>.js`: each command is ~5 lines
   (parse → one service call → format). Declare `permission`/`cooldown` in the object.
4. **Prices/loot** — add entries to `items.PRICES` / `LOOT` so `!sell` and
   `!inventory` work with zero extra code.
5. **Tests** — deterministic service cases (seeded rng, frozen clock) in
   `test/services.test.js`; a dispatch case if it touches mentions/permissions.
6. If it needs new persisted fields, add them to `defaultUser` in
   `src/core/store.js` **and** the Mongoose schema in `src/db/models.js`.

## Persistence: now and phase 2

- **Now:** `data/store.json`, atomic tmp+rename writes, debounced saves.
  Zero config — works locally and in tests. On Render, the filesystem is
  ephemeral unless you attach a persistent disk and set `STORE_PATH`.
- **Phase 2 (designed-in):** `src/db/models.js` already mirrors the JSON
  shape field-for-field. A Mongo adapter then implements the same
  `getUser/getGroup/saveSoon` surface and `createEngine` swaps it in —
  services and commands don't change, because they only touch plain docs.
  Set `MONGO_URI` when that lands; scale-out (multiple instances) needs it,
  since two JSON stores would diverge.

## Deliberate decisions

- **No `!eval`, no shell command.** Owner-only code execution in a public
  Messenger bot is a takeover waiting for one leaked owner id. Admins get
  prefix/maintenance/disable/ban/kick instead.
- **Canvas is optional.** `src/cards.js` lazy-requires `@napi-rs/canvas`;
  missing/broken binary → text cards. The bot must never die over a picture.
- **Express is optional too.** `src/server.js` falls back to `node:http`;
  `/health` answers before `npm install` finishes and even if Messenger
  login fails.
- **AI failures are features, not crashes.** No `GROQ_API_KEY` → friendly
  setup message; API errors are caught and reported in-chat.
- **Cooldowns are in-memory.** Per-process is fine for one instance.
  (Redis is the phase-3 answer if this ever runs multi-instance.)
- **Anti-ban:** `selfListen:false`, no presence/mark-read noise (login
  options in `engine.js`), per-command cooldowns, replies threaded to the
  user's message. Don't raise command spam rates on a real account.
