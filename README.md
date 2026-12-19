# The Klerk Bot

An advanced **Facebook Messenger** bot — one shared economy where every
system feeds the same wallet, inventory, XP and energy:

- 💰 **Economy** — wallet, bank with interest, daily rewards + streaks, work, pay/gift, richest leaderboard
- 🐾 **Pets** — 9 adoptable species + 6 evolutions, needs system (hunger/thirst/mood/pet-energy, sickness), traits & tricks, breeding, evolution, rebirth prestige, fusion, gifting/trading, PvP arena, daily pet quest, contests/shows, legendary encounters, rescues, a species dex, pet shop with toys/medicine/costumes, canvas pet cards
- 🐣 **Pokemon** — wild pokemon spawn every 15 minutes in chat; reply with the real name to catch (catch rate by rarity); build your collection, view stats, release duplicates, leaderboard; admin-controlled with `!pokespawn` / `!pokestop`
- 🚗 **GTA street life** — jobs (taxi/courier/delivery/racer), crime & heists with wanted levels and jail, street races, cars, weapons, bribes
- 🎰 **Games** — slots, dice guessing, coinflip, rock-paper-scissors
- 🛠️ **Admin** — per-chat prefix, maintenance mode, command disable/enable, ban/unban, kick, group admins, owner tier
- 🤖 **AI** — `!ask` / `!summarize` via Groq (OpenAI-compatible), reply-to-message context
- ⚔️ **RPG** — turn-based monster battles, daily boss for gems, persistent HP + healing, canvas profile cards
- 👯 **Social** — hug/kiss/slap/pat/poke, marry/divorce, bestie, couples
- 🌾 **Farming** — buy seeds, grow in real time, harvest, sell (more plots as you level)
- 🏹 **Hunting · 🎣 Fishing · ⛏️ Mining** — energy-based gathering with weighted loot tables incl. rares, skill-up luck, and tool tiers
- 📜 **Daily quests** — 3 seeded missions a day that track real gameplay, claim rewards, plus an all-done bonus chest. Weekly and monthly boards also available with larger rewards.
- 🔧 **Tool upgrades** — rod/bow/pickaxe/hoe (4 tiers each): bonus-loot chance, the main cash sink balancing daily/work/crime income

394 commands across 15 domains. Full design rationale: [ARCHITECTURE.md](ARCHITECTURE.md).

## Quick start (local)

```bash
npm install
cp .env.example .env        # then edit it (see below)
npm start                   # node index.js
npm test                    # 19 tests: core + services + dispatch (mock API)
```

### Getting your APPSTATE + ids

1. Log into facebook.com in a browser, open DevTools → Application →
   Cookies → `https://www.facebook.com`, and copy the cookies as a JSON
   array (standard "appstate" export). Put it in `APPSTATE` (env) or save
   it as `appstate.json` next to `index.js` (git-ignored — never commit it).
2. Run the bot once, then in any chat send `!id` — your user id goes in
   `ADMIN_IDS` (comma-separated for multiple owners). Without it, owner
   commands (`!maintenance`, `!owners`) are unusable.
3. Optional: `GROQ_API_KEY` enables `!ask` (free tier at console.groq.com).
4. Optional: attach a persistent disk and set `STORE_PATH`, or keep the
   default `./data/store.json` locally.

In Messenger, prefix commands with `!` (default): `!daily`, `!adopt fox`,
`!plant carrot`, `!hunt`, `!crime`, `!help rpg` …

### Deploy (Render)

1. New Web Service from this repo. Build: `npm install`. Start: `npm start`.
2. Env vars: `APPSTATE` (cookie JSON string), `ADMIN_IDS`, `BOT_PREFIX`,
   `GROQ_API_KEY` (optional), `STORE_PATH` on a persistent disk (optional).
3. Health check path: `/health`.

> ⚠️ The JSON store is a single file. It is perfect for one instance.
> For multi-instance or ephemeral-filesystem hosts, phase 2 is the Mongo
> adapter — schemas already mirror the store shape in `src/db/models.js`
> (see ARCHITECTURE.md).

## Command map

| Domain | Commands |
|---|---|
| Admin | `setprefix`, `maintenance` (owner), `disable`, `enable`, `ban`, `unban`, `bannedlist`, `kick`, `gcinfo`, `owners` (owner), `broadcast`, `reload`, `clearuser`, `givemoney`, `giveitem`, `setlevel`, `setuserxp`, `setuserbank`, `forcebackup`, `userinfo`, `storeinfo`, `resetcooldowns`, `addmymoney`, `msgcount`, `membercount`, `msgsummary` |
| AI | `ask`, `summarize`, `klerk` |
| Economy | `balance`, `bank`, `beg`, `buy`, `daily`, `deposit`, `interest`, `inventory`, `jackpot`, `jobs`, `loan`, `loanpay`, `lottery`, `monthly`, `networth`, `pay`, `scratch`, `sell`, `sellall`, `tools`, `top`, `treasure`, `upgrade`, `weekly`, `withdraw`, `work` |
| Farming | `farm`, `farmstats`, `plant`, `harvest`, `crops`, `seeds`, `buyseed`, `sellcrop`, `watercrop`, `fertilize`, `livestock`, `buyanimal`, `feedanimals`, `milk`, `eggs`, `collectproducts`, `weather`, `beehive`, `honey`, `farmrank`, `buyland` |
| Games | `slots`, `dice`, `coinflip`, `rps`, `8ball`, `riddle`, `trivia`, `guess`, `wouldyourather`, `neverhaveiever`, `mathgame`, `fortune`, `horoscope`, `personality`, `iqtest`, `emojify`, `randomfact`, `randomnumber`, `randomcolor`, `randomcountry`, `hotornot`, `guessage` |
| Gathering | `hunt`, `fish`, `mine` |
| GTA | `job`, `crime`, `heist`, `race`, `dragrace`, `drift`, `drive`, `bribe`, `buycar`, `carsell`, `buyweapon`, `weaponshop`, `garage`, `armor`, `health`, `wanted`, `jail`, `police`, `racing`, `racestats`, `vehicleinfo`, `vehiclecollection`, `criminalrecord`, `missions` |
| Pets | `pets`, `adopt`, `pet`, `feed`, `water`, `play`, `train`, `petbattle`, `petset`, `petcare`, `petname`, `petshop`, `petbuy`, `petgift`, `petbreed`, `petheal`, `petwalk`, `pettrick`, `pettoy`, `pettrade`, `petinventory`, `petquest`, `petrank`, `petrescue`, `petrelease`, `petdex`, `petfusion`, `petevolve`, `petrebirth`, `petcostume`, `petequip`, `pethunt`, `petadventure`, `petlegend`, `petarena`, `petcompetition`, `petshow`, `pethotel` (+ aliases: petfeed, pettrain, petstats, petdoctor…) |
| Pokemon | `pokemon`, `pokestats`, `pokestop`, `pokespawn`, `pokerelease`, `poketop`, `pokedex` |
| Quests | `quests`, `claim`, `claimbonus`, `wquests`, `wquestclaim`, `wquestbonus`, `mquests`, `mquestclaim`, `mquestbonus` |
| RPG | `stats`, `battle`, `boss`, `heal`, `usepotion`, `duel`, `arena`, `monsterhunt`, `summon`, `raid`, `guildcreate`, `guildjoin`, `guildleave`, `guildinfo`, `monsterdex`, `worldboss` |
| Settings | `setlang`, `settz`, `setcurrency`, `setcurrpos`, `setnotif`, `setdatefmt`, `settimefmt`, `setmaxdisplay`, `setdefaultcat`, `showxp`, `setenergynotify`, `setdailyremind`, `settheme`, `setfooter`, `setlevelup`, `setspam`, `setanti`, `setreaction` |
| Social | `gift`, `hug`, `kiss`, `slap`, `pat`, `poke`, `cuddle`, `highfive`, `dance`, `flirt`, `compliment`, `roast`, `duet`, `marry`, `divorce`, `wedding`, `breakup`, `bestie`, `bestfriend`, `crush`, `unfriend`, `couple`, `relationshipstatus`, `ship`, `rate`, `truth`, `dare`, `confess`, `forgive`, `loveletter`, `nickname`, `anniversary`, `friends`, `friendshiptest`, `socialrank` |
| System | `ping`, `count`, `help` (beautiful category boxes), `menu`, `uptime`, `id`, `profile`, `energy`, `skills` |

Amounts accept suffixes: `!deposit 10k`, `!slots 2.5k`.

## Structure in 10 seconds

`index.js` boots store + loader + engine + health server + Messenger login.
`src/core` is the framework (router, loader, cooldowns, permissions, store).
`src/services` is all game logic — pure functions with injected rng/clock,
which is why the whole game is testable on a phone with a mock API.
`commands/<domain>.js` are thin adapters on top. Details and the recipe for
adding a new system: [ARCHITECTURE.md](ARCHITECTURE.md).

## Canvas Cards

The bot renders rich canvas cards for the economy status commands (when
`@napi-rs/canvas` is installed). Falls back to plain text automatically if
canvas isn't available.

| Command | Card |
|---|---|
| `!balance` | Wallet / bank / gems with wealth-tier savage header, XP/HP/energy bars, savage footer |
| `!networth` | Full net-worth breakdown (cash, bank, inventory, pets, car, weapon) with savage header/footer |
| `!top` | Richest players leaderboard with medal ranks and savage footer |
| `!profile` | Player profile with level, XP, skills, stats |
| `!pet` | Active pet card with stats bars |

Wealth tiers: `BROKE AS A JOKE` → `PAYCHECK TO PAYCHECK` → `GETTING THERE` →
`BALLIN' OUT OF CONTROL` → `WALKING ATM` → `LEGENDARY BILLIONAIRE`, each with
its own color and emoji.

## Tuning

Game balance lives in `config.js` → `tuning` (daily reward, energy regen,
bank interest, jail length…) and price/loot tables in
`src/services/items.js` / `src/services/farming.js` / `src/services/pets.js`.
Change numbers there — never copy-paste economy rules into commands.

## Safety notes

- `appstate.json` and `.env` are git-ignored. A leaked appstate is a leaked
  Facebook session — rotate it immediately if exposed.
- There is deliberately **no `!eval`** command (see ARCHITECTURE.md).
- Use a dedicated/bot Facebook account, keep command rates sane
  (cooldowns are built in), and expect Meta to challenge automated logins.
