'use strict';
const economy = require('./economy');
const items = require('./items');
const pets = require('./pets');
const farming = require('./farming');
const gathering = require('./gathering');
const gta = require('./gta');
const rpg = require('./rpg');
const games = require('./games');
const social = require('./social');
const ai = require('./ai');
const tools = require('./tools');
const quests = require('./quests');
const pokemon = require('./pokemon');
const stocks = require('./stocks');
const businesses = require('./businesses');
const properties = require('./properties');
const crypto = require('./crypto');
const crates = require('./crates');

/**
 * createServices wires the pure service functions to this bot's rng, clock
 * and tuning knobs. Commands only ever see ctx.svc.* — e.g.
 * ctx.svc.economy.daily(user) — never raw Math.random/Date.now. Tests build
 * services with a seeded rng and a frozen clock, so every system is
 * deterministic under test.
 *
 * This factory is also where quest progress is fed: after a successful
 * action, wrappers call quests.bump(user, metric, amount). Services stay
 * decoupled from quests (no circular requires) — the factory orchestrates.
 */
function createServices({ config = {}, rng = Math.random, nowFn = Date.now } = {}) {
  const tuning = { ...economy.DEFAULT_TUNING, ...((config && config.tuning) || {}) };
  const env = () => ({ rng, tuning, now: nowFn() });
  const track = (user, metric, amount = 1) => {
    try { quests.bump(user, metric, amount, { now: nowFn() }); } catch { /* quests never break actions */ }
    try { quests.bumpWeekly(user, metric, amount, { now: nowFn() }); } catch { /* quests never break actions */ }
    try { quests.bumpMonthly(user, metric, amount, { now: nowFn() }); } catch { /* quests never break actions */ }
  };

  /** Sweep `autobankPct` % of a payout into the bank (bankroll setting). */
  function sweepBank(user, result, envOpts) {
    const pct = (user.settings && user.settings.autobankPct) || 0;
    if (!pct || pct <= 0) return result;
    const pay = result.pay != null ? result.pay : result.reward;
    const sweep = Math.floor((pay || 0) * pct / 100);
    if (sweep <= 0) return result;
    economy.deposit(user, sweep);
    return { ...result, swept: sweep, money: user.money, bank: user.bank };
  }

  return {
raw: { economy, items, pets, farming, gathering, gta, rpg, games, social, ai, tools, quests, pokemon, stocks, businesses, properties, crypto, crates },
    economy: {
      // pure, no env needed
      addMoney: economy.addMoney, spendMoney: economy.spendMoney,
      transfer: economy.transfer, deposit: economy.deposit, withdraw: economy.withdraw,
      addXP: economy.addXP, addSkillXp: economy.addSkillXp,
      levelFromXp: economy.levelFromXp, xpThreshold: economy.xpThreshold,
      maxHp: economy.maxHp, ensureHp: economy.ensureHp, skillLevel: economy.skillLevel,
      assertPositiveInt: economy.assertPositiveInt,
      JOBS: economy.JOBS,
      assertPositiveInt: economy.assertPositiveInt, // was missing -> !loan crashed
      applyOverdueInterest: economy.applyOverdueInterest,
      GEM_SELL_PRICE: economy.GEM_SELL_PRICE, GEM_BUY_PRICE: economy.GEM_BUY_PRICE,
      COIN_BUY_RATE: economy.COIN_BUY_RATE, COIN_SELL_RATE: economy.COIN_SELL_RATE,
      addCoins: economy.addCoins, spendCoins: economy.spendCoins,
      buyCoins: economy.buyCoins, sellCoins: economy.sellCoins,
      // env-bound (+ quest tracking)
      regen: (u) => economy.regen(u, env()),
      spendEnergy: (u, amt) => economy.spendEnergy(u, amt, env()),
      daily: (u) => {
        const r = economy.daily(u, env());
        const late = economy.applyOverdueInterest(u, env());
        const biz = businesses.dailyIncome(u);
        if (biz.total > 0) economy.addMoney(u, biz.total);
        const prop = properties.dailyRent(u);
        if (prop.total > 0) economy.addMoney(u, prop.total);
        track(u, 'daily');
        return sweepBank(u, { ...r, lateFee: late.fee, businessIncome: biz.total, businessNames: biz.names, propertyIncome: prop.total, propertyNames: prop.names, money: u.money }, env());
      },
      work: (u) => {
        const r = economy.work(u, env());
        const late = economy.applyOverdueInterest(u, env());
        track(u, 'work');
        track(u, 'earn', r.pay);
        return sweepBank(u, { ...r, lateFee: late.fee, pay: r.pay }, env());
      },
      weekly: (u) => { const r = economy.weekly(u, env()); track(u, 'weekly'); return r; },
      monthly: (u) => { const r = economy.monthly(u, env()); track(u, 'monthly'); return r; },
      beg: (u) => { const r = economy.beg(u, env()); const late = economy.applyOverdueInterest(u, env()); track(u, 'beg'); if (r.success) track(u, 'earn', r.amount); return sweepBank(u, { ...r, pay: r.amount }, env()); },
      jackpot: (u) => { const r = economy.jackpot(u, env()); track(u, 'gamble'); return r; },
      loan: (u, amt) => { const r = economy.loan(u, amt, env()); track(u, 'loan'); return r; },
      loanpay: (u, amt) => { const r = economy.loanpay(u, amt, env()); const late = economy.applyOverdueInterest(u, env()); return { ...r, lateFee: late.fee }; },
      scratch: (u) => { const r = economy.scratch(u, env()); track(u, 'gamble'); if (r.payout) track(u, 'earn', r.payout); return r; },
      treasure: (u) => { const r = economy.treasure(u, env()); track(u, 'treasure'); if (r.amount) track(u, 'earn', r.amount); return r; },
      sellGems: (u, qty) => { const r = economy.sellGems(u, qty); track(u, 'earn', r.total); return r; },
      buyGems: (u, qty) => economy.buyGems(u, qty),
      pickpocket: (u, victim) => { const r = economy.pickpocket(u, victim, env()); if (r.success) track(u, 'pickpocket'); return r; },
      // True net worth: wallet + bank - debt + inventory + gems + pets
      // (species price + level) + car/weapon (actual prices) + stocks +
      // businesses. (Was: dead binding + flat $5k/$2k guesses, debt ignored.)
      networth: (u) => {
        const invValue = Object.entries(u.inventory || {})
          .reduce((s, [k, q]) => s + ((items.PRICES[k] || 0) * (q || 0)), 0);
        const petValue = (u.pets || []).reduce((s, p) => {
          const sp = pets.SPECIES[p.species];
          return s + (sp ? sp.price : 0) + (p.level || 1) * 50;
        }, 0);
        const carValue = u.car && gta.CARS[u.car] ? gta.CARS[u.car].price : 0;
        const weaponValue = u.weapon && gta.WEAPONS[u.weapon] ? gta.WEAPONS[u.weapon].price : 0;
        const stockValue = stocks.portfolio(u, env()).totalValue;
        const bizValue = businesses.ownedList(u).reduce((s, b) => s + b.price, 0);
        const propValue = properties.ownedList(u).reduce((s, p) => s + p.price, 0);
        const gemsValue = (u.gems || 0) * economy.GEM_SELL_PRICE;
        const parts = {
          money: u.money || 0, bank: u.bank || 0, debt: u.debt || 0,
          inventory: invValue, gems: gemsValue, pets: petValue,
          car: carValue, weapon: weaponValue, stocks: stockValue, businesses: bizValue, properties: propValue,
        };
        const total = parts.money + parts.bank - parts.debt + invValue + gemsValue
          + petValue + carValue + weaponValue + stockValue + bizValue + propValue;
        return { total, parts };
      },
    },
    stocks: {
      todayPrices: () => stocks.todayPrices(nowFn()),
      buyStock: (u, ticker, shares) => { const r = stocks.buyStock(u, ticker, shares, env()); track(u, 'stockbuy'); return r; },
      sellStock: (u, ticker, shares) => { const r = stocks.sellStock(u, ticker, shares, env()); track(u, 'stocksell'); if (r.proceeds) track(u, 'earn', r.proceeds); return r; },
      portfolio: (u) => stocks.portfolio(u, env()),
    },
    businesses: {
      businessList: (u) => businesses.businessList(u),
      buyBusiness: (u, key) => businesses.buyBusiness(u, key),
      ownedList: (u) => businesses.ownedList(u),
      dailyIncome: (u) => businesses.dailyIncome(u),
    },
    properties: {
      propertyList: (u) => properties.propertyList(u),
      buyProperty: (u, key) => properties.buyProperty(u, key),
      ownedList: (u) => properties.ownedList(u),
      dailyRent: (u) => properties.dailyRent(u),
    },
    crypto: {
      todayPrices: () => crypto.todayPrices(nowFn()),
      buyCrypto: (u, coinId, usd) => { const r = crypto.buyCrypto(u, coinId, usd, env()); track(u, 'cryptobuy'); return r; },
      sellCrypto: (u, coinId, usdOrAll) => { const r = crypto.sellCrypto(u, coinId, usdOrAll, env()); track(u, 'cryptosell'); if (r.proceeds) track(u, 'earn', r.proceeds); return r; },
      portfolio: (u) => crypto.cryptoPortfolio(u, env()),
    },
    items: {
      ...items,
      sellItem: (u, item, qty) => { const r = items.sellItem(u, item, qty); track(u, 'earn', r.total); u.stats.soldTotal = (u.stats.soldTotal || 0) + r.total; return r; },
      sellAll: (u) => { const r = items.sellAll(u); track(u, 'earn', r.total); u.stats.soldTotal = (u.stats.soldTotal || 0) + r.total; return r; },
    },
    crates: {
      list: () => crates.CRATES,
      open: (u, type) => { const r = crates.openCrate(u, type, env()); track(u, 'crate'); return r; },
    },
    pets: {
      petStats: pets.petStats, activePet: pets.activePet, addPetXp: pets.addPetXp,
      ensurePet: pets.ensurePet,
      adopt: (u, species, name) => { const p = pets.adopt(u, species, name, env()); track(u, 'adopt'); return p; },
      setActive: pets.setActive,
      rename: pets.rename,
      feed: (u) => { const p = pets.feed(u); track(u, 'feed'); return p; },
      giveWater: pets.giveWater,
      play: (u) => pets.play(u, env()),
      train: (u) => { const r = pets.train(u, env()); track(u, 'train'); return r; },
      battleWild: (u) => { const r = pets.battleWild(u, env()); track(u, 'petbattle'); return r; },
      walk: (u) => pets.walk(u, env()),
      trick: (u) => pets.trick(u, env()),
      toy: (u, key) => pets.toy(u, key, env()),
      heal: pets.heal,
      hotel: pets.hotel,
      careStatus: (u) => pets.careStatus(u, env()),
      buyPetItem: pets.buyPetItem,
      petInventory: pets.petInventory,
      equip: pets.equip,
      giftPet: pets.giftPet,
      tradePets: pets.tradePets,
      breed: (u, to, name) => pets.breed(u, to, name, env()),
      arena: (u, to) => pets.arena(u, to, env()),
      petFight: (u, to) => pets.petFight(u, to, env()),
      petSkills: () => pets.PET_SKILLS,
      learnSkill: (u, key) => pets.learnSkill(u, key),
      forgetSkill: (u, key) => pets.forgetSkill(u, key),
      duelTurn: (a, d, skill, rng) => pets.duelTurn(a, d, skill, rng),
      duelPetHp: (p) => pets.duelPetHp(p),
      resetDuelHp: (p) => pets.resetDuelHp(p),
      useSkill: (pet, key, target, rng) => pets.useSkill(pet, key, target, rng),
      contest: (u, mode) => pets.contest(u, mode, env()),
      huntWithPet: (u) => pets.huntWithPet(u, env()),
      adventure: (u) => pets.adventure(u, env()),
      legend: (u) => pets.legend(u, env()),
      rescue: (u) => pets.rescue(u, env()),
      release: pets.release,
      revivePet: (u, idx) => pets.revivePet(u, idx, env()),
      deletePet: pets.deletePet,
      dexList: pets.dexList,
      petRank: pets.petRank,
      evolve: pets.evolve,
      rebirth: pets.rebirth,
      fusion: (u, idx) => pets.fusion(u, idx, env()),
      petQuestStatus: (u) => pets.petQuestStatus(u, env()),
      claimPetQuest: (u) => pets.claimPetQuest(u, env()),
    },
    farming: {
      maxPlots: farming.maxPlots,
      plant: (u, crop) => { const p = farming.plant(u, crop, env()); track(u, 'plant'); return p; },
      harvest: (u) => { const r = farming.harvest(u, env()); track(u, 'harvest', r.harvested.length); return r; },
      status: (u) => farming.status(u, env()),
      buyLand: (u) => { const r = farming.buyLand(u, env()); track(u, 'farm'); return r; },
      buyAnimal: (u, kind) => { const r = farming.buyAnimal(u, kind, env()); track(u, 'farm'); return r; },
      feedAnimals: (u) => { const r = farming.feedAnimals(u, env()); return r; },
      collectProducts: (u) => { const r = farming.collectProducts(u, env()); track(u, 'harvest', r.collected.length); return r; },
      weather: (u) => farming.weather(env()),
      waterCrop: (u, crop) => farming.waterCrop(u, crop, env()),
      fertilize: (u, crop) => farming.fertilize(u, crop, env()),
      farmStats: (u) => farming.farmStats(u),
    },
    gathering: {
      doGather: (u, kind) => {
        const r = gathering.doGather(u, kind, env());
        track(u, kind); track(u, 'gather');
        return r;
      },
    },
    gta: {
        doJob: (u, job) => { const r = gta.doJob(u, job, env()); track(u, 'job'); track(u, 'earn', r.pay); return r; },
        crime: (u) => { const r = gta.crime(u, env()); if (r.success) { track(u, 'crime'); track(u, 'earn', r.pay); } return r; },
        heist: (u) => { const r = gta.heist(u, env()); if (r.success) { track(u, 'heist'); track(u, 'earn', r.pay); } return r; },
        race: (u) => gta.race(u, env()),
        dragrace: (u) => gta.dragRace(u, env()),
        drift: (u) => gta.driftRace(u, env()),
        bribe: (u) => gta.bribe(u, env()),
        buyCar: gta.buyCar, buyWeapon: gta.buyWeapon, buyArmor: gta.buyArmor, sellCar: gta.sellCar,
        garageStatus: (u) => gta.garageStatus(u, nowFn()),
        isJailed: (u) => gta.isJailed(u, nowFn()),
        criminalRecord: (u) => gta.criminalRecord(u),
        chopshop: (u) => gta.chopshop(u, env()),
        tune: (u) => gta.tune(u, env()),
        wash: (u) => gta.wash(u, env()),
        gtastash: (u) => gta.gtastash(u, env()),
        gtaransom: (u) => gta.gtaransom(u, env()),
        gtacut: (u) => gta.gtacut(u, env()),
      },
    rpg: {
      MONSTERS: rpg.MONSTERS,
      BOSSES: rpg.BOSSES,
      playerStats: rpg.playerStats,
      battle: (u, opts = {}) => { const r = rpg.battle(u, { ...env(), ...opts }); track(u, 'battle'); return r; },
      boss: (u) => { const r = rpg.battle(u, { ...env(), boss: true }); track(u, 'battle'); if (r.win) track(u, 'boss'); return r; },
      heal: rpg.heal,
      usepotion: (u) => rpg.usePotion(u),
      duel: (u, target) => rpg.duel(u, target, env()),
      arenarank: (users) => rpg.arenaRanking(users),
      monsterhunt: (u, name) => rpg.monsterHunt(u, name, env()),
      summon: (u) => rpg.summon(u, env()),
      guildcreate: (u, name) => rpg.guildCreate(u, name, nowFn()),
      guildjoin: (u, id) => rpg.guildJoin(u, id, nowFn()),
      guildleave: (u) => rpg.guildLeave(u),
      guildinfo: (u) => rpg.guildInfo(u),
      raid: (u) => { const r = rpg.raid(u, env()); track(u, 'battle'); if (r.win) track(u, 'boss'); return r; },
    },
    games: {
      slots: (u, bet) => { const r = games.slots(u, bet, env()); track(u, 'gamble'); return r; },
      dice: (u, bet, guess) => { const r = games.dice(u, bet, guess, env()); track(u, 'gamble'); return r; },
      coinflip: (u, bet, choice) => { const r = games.coinflip(u, bet, choice, env()); track(u, 'gamble'); return r; },
      rps: (u, bet, choice) => { const r = games.rps(u, bet, choice, env()); track(u, 'gamble'); return r; },
    },
    social: {
      interact: social.interact, gift: social.gift,
      marry: (u, target) => social.marry(u, target, nowFn()),
      divorce: social.divorce,
      setBestie: (u, target) => social.setBestie(u, target, nowFn()),
      setCrush: (u, target) => social.setCrush(u, target, nowFn()),
      removeBestie: social.removeBestie,
      compatibility: social.compatibility,
      pair: (u, target) => social.pair(u, target, nowFn()),
      unpair: social.unpair,
      propose: (u, target) => social.propose(u, target, nowFn()),
      acceptPropose: (target, proposer) => social.acceptPropose(target, proposer, nowFn()),
      declinePropose: (target, from) => social.declinePropose(target, from),
    },
    tools: {
      toolOf: tools.toolOf, toolBonus: tools.toolBonus, toolList: tools.toolList,
      upgrade: tools.upgrade, ensureTools: tools.ensureTools,
    },
    quests: {
      boardStatus: (u) => quests.boardStatus(u, env()),
      claim: (u, ref) => quests.claim(u, ref, env()),
      claimBonus: (u) => quests.claimBonus(u, env()),
      bump: (u, metric, amt) => quests.bump(u, metric, amt, env()),
      boardStatusWeekly: (u) => quests.boardStatusWeekly(u, env()),
      claimWeekly: (u, ref) => quests.claimWeekly(u, ref, env()),
      claimBonusWeekly: (u) => quests.claimBonusWeekly(u, env()),
      bumpWeekly: (u, metric, amt) => quests.bumpWeekly(u, metric, amt, env()),
      boardStatusMonthly: (u) => quests.boardStatusMonthly(u, env()),
      claimMonthly: (u, ref) => quests.claimMonthly(u, ref, env()),
      claimBonusMonthly: (u) => quests.claimBonusMonthly(u, env()),
      bumpMonthly: (u, metric, amt) => quests.bumpMonthly(u, metric, amt, env()),
    },
    pokemon: {
      spawn: (group, rng, now) => pokemon.spawnPokemon(group, rng, now),
      tryCatch: (group, user, guess, rng, now) => pokemon.tryCatch(group, user, guess, rng, now),
      release: (user, name) => pokemon.releasePokemon(user, name),
      stats: (user) => pokemon.pokemonStats(user),
      list: () => pokemon.POKEMON,
    },
    ai: ai.create({
      apiKey: config.groqApiKey,
      model: config.groqModel,
      fetchFn: config.fetchFn,
    }),
  };
}

module.exports = { createServices, economy, items, pets, farming, gathering, gta, rpg, games, social, ai, tools, quests };
