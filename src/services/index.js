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

/**
 * createServices wires the pure service functions to this bot's rng, clock
 * and tuning knobs. Commands only ever see ctx.svc.* — e.g.
 * ctx.svc.economy.daily(user) — never raw Math.random/Date.now. Tests build
 * services with a seeded rng and a frozen clock, so every system is
 * deterministic under test.
 */
function createServices({ config = {}, rng = Math.random, nowFn = Date.now } = {}) {
  const tuning = { ...economy.DEFAULT_TUNING, ...((config && config.tuning) || {}) };
  const env = () => ({ rng, tuning, now: nowFn() });

  return {
    raw: { economy, items, pets, farming, gathering, gta, rpg, games, social, ai },
    economy: {
      // pure, no env needed
      addMoney: economy.addMoney, spendMoney: economy.spendMoney,
      transfer: economy.transfer, deposit: economy.deposit, withdraw: economy.withdraw,
      addXP: economy.addXP, addSkillXp: economy.addSkillXp,
      levelFromXp: economy.levelFromXp, xpThreshold: economy.xpThreshold,
      maxHp: economy.maxHp, ensureHp: economy.ensureHp, skillLevel: economy.skillLevel,
      // env-bound
      regen: (u) => economy.regen(u, env()),
      spendEnergy: (u, amt) => economy.spendEnergy(u, amt, env()),
      daily: (u) => economy.daily(u, env()),
      work: (u) => economy.work(u, env()),
    },
    items,
    pets: {
      petStats: pets.petStats, activePet: pets.activePet, addPetXp: pets.addPetXp,
      adopt: (u, species, name) => pets.adopt(u, species, name, env()),
      setActive: pets.setActive,
      feed: pets.feed,
      train: (u) => pets.train(u, env()),
      battleWild: (u) => pets.battleWild(u, env()),
    },
    farming: {
      maxPlots: farming.maxPlots,
      plant: (u, crop) => farming.plant(u, crop, env()),
      harvest: (u) => farming.harvest(u, env()),
      status: (u) => farming.status(u, env()),
    },
    gathering: {
      doGather: (u, kind) => gathering.doGather(u, kind, env()),
    },
    gta: {
      doJob: (u, job) => gta.doJob(u, job, env()),
      crime: (u) => gta.crime(u, env()),
      heist: (u) => gta.heist(u, env()),
      race: (u) => gta.race(u, env()),
      bribe: (u) => gta.bribe(u, env()),
      buyCar: gta.buyCar, buyWeapon: gta.buyWeapon,
      garageStatus: (u) => gta.garageStatus(u, nowFn()),
      isJailed: (u) => gta.isJailed(u, nowFn()),
    },
    rpg: {
      playerStats: rpg.playerStats,
      battle: (u, opts = {}) => rpg.battle(u, { ...env(), ...opts }),
      boss: (u) => rpg.battle(u, { ...env(), boss: true }),
      heal: rpg.heal,
    },
    games: {
      slots: (u, bet) => games.slots(u, bet, env()),
      dice: (u, bet, guess) => games.dice(u, bet, guess, env()),
      coinflip: (u, bet, choice) => games.coinflip(u, bet, choice, env()),
      rps: (u, bet, choice) => games.rps(u, bet, choice, env()),
    },
    social: {
      interact: social.interact, gift: social.gift,
      marry: (u, target) => social.marry(u, target, nowFn()),
      divorce: social.divorce,
      setBestie: (u, target) => social.setBestie(u, target, nowFn()),
    },
    ai: ai.create({
      apiKey: config.groqApiKey,
      model: config.groqModel,
      fetchFn: config.fetchFn,
    }),
  };
}

module.exports = { createServices, economy, items, pets, farming, gathering, gta, rpg, games, social, ai };
