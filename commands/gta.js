'use strict';
const gta = require('../src/services/gta');
const { formatMoney, duration } = require('../src/core/helpers');

function jailText(r) {
  return `\n🚔 Busted! You're in jail for ${duration(r.jailMs)} — !bribe ($500) gets you out.`;
}

module.exports = [
  {
    name: 'job', aliases: ['gtawork'], category: 'GTA', cooldown: 5,
    description: 'Work a street job (taxi/courier/delivery/racer)', usage: 'job <taxi|courier|delivery|racer>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        throw new Error(`Jobs: ${Object.entries(gta.JOBS).map(([k, j]) => `${j.emoji}${k}`).join(' • ')} — usage ${ctx.prefix}job taxi`);
      }
      const r = ctx.svc.gta.doJob(ctx.user, ctx.args[0]);
      await ctx.reply(`${r.emoji} Job done as ${r.label}: +$${formatMoney(r.pay)}.${r.wantedUp ? '\n⭐ The race drew police attention — wanted level up!' : ''}\n💵 Wallet: $${formatMoney(ctx.user.money)}`);
    },
  },
  {
    name: 'crime', aliases: ['rob'], category: 'GTA', cooldown: 8,
    description: 'Commit a street crime — good money, jail risk', usage: 'crime',
    async execute(ctx) {
      const r = ctx.svc.gta.crime(ctx.user);
      if (r.success) {
        await ctx.reply(`🚨 Crime pays! You grabbed $${formatMoney(r.pay)}.\n⭐ Wanted level: ${r.wanted} (more wanted = easier to catch, !bribe to clear it)`);
      } else {
        await ctx.reply(`🚔 The job went wrong.${jailText(r)}`);
      }
    },
  },
  {
    name: 'heist', aliases: ['bankrob'], category: 'GTA', cooldown: 30,
    description: 'Hit a big target — huge payout, double jail time if caught', usage: 'heist',
    async execute(ctx) {
      const r = ctx.svc.gta.heist(ctx.user);
      if (r.success) {
        await ctx.reply(`💰 HEIST SUCCESS! $${formatMoney(r.pay)}${r.gems ? ` + ${r.gems}💎` : ''}!\n⭐ Wanted level: ${r.wanted}`);
      } else {
        await ctx.reply(`🚔 Heist failed! Fined $${formatMoney(r.fine)}.${jailText(r)}`);
      }
    },
  },
  {
    name: 'race', aliases: ['streetrace'], category: 'GTA', cooldown: 10,
    description: 'Street race your car for $350 ($100 entry)', usage: 'race',
    async execute(ctx) {
      const r = ctx.svc.gta.race(ctx.user);
      await ctx.reply(r.win
        ? `🏁 You won the race! +$${formatMoney(r.payout)} (better cars win more often — !buycar).`
        : '🏁 You lost the race and the $100 entry fee. Upgrade your ride with !buycar.');
    },
  },
  {
    name: 'bribe', aliases: ['bail'], category: 'GTA', cooldown: 3,
    description: 'Bribe out of jail ($500) or clear wanted ($300/level)', usage: 'bribe',
    async execute(ctx) {
      const r = ctx.svc.gta.bribe(ctx.user);
      await ctx.reply(r.freedFromJail
        ? `🕊️ Bribed your way out of jail for $${formatMoney(r.cost)}. Stay out of trouble.`
        : `🕊️ Paid $${formatMoney(r.cost)} to make your wanted level disappear.`);
    },
  },
  {
    name: 'buycar', aliases: ['buyvehicle'], category: 'GTA', cooldown: 3,
    description: 'Buy a car (better cars win more races)', usage: 'buycar <model>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        throw new Error(`Cars: ${Object.entries(gta.CARS).map(([k, c]) => `${c.emoji}${k} $${formatMoney(c.price)}`).join(' • ')}`);
      }
      const key = ctx.svc.gta.buyCar(ctx.user, ctx.args[0]);
      const car = gta.CARS[key];
      await ctx.reply(`${car.emoji} You bought a ${car.label} for $${formatMoney(car.price)}! Try !race.`);
    },
  },
  {
    name: 'buyweapon', aliases: ['buygun'], category: 'GTA', cooldown: 3,
    description: 'Buy a weapon (better crime/heist odds, more RPG attack)', usage: 'buyweapon <weapon>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        throw new Error(`Weapons: ${Object.entries(gta.WEAPONS).map(([k, w]) => `${w.emoji}${k} $${formatMoney(w.price)}`).join(' • ')}`);
      }
      const key = ctx.svc.gta.buyWeapon(ctx.user, ctx.args[0]);
      const w = gta.WEAPONS[key];
      await ctx.reply(`${w.emoji} You bought a ${w.label} for $${formatMoney(w.price)}!`);
    },
  },
  {
    name: 'garage', aliases: ['gta'], category: 'GTA', cooldown: 3,
    description: 'Your car, weapon, wanted level and jail status', usage: 'garage',
    async execute(ctx) {
      const s = ctx.svc.gta.garageStatus(ctx.user);
      const lines = [
        `🚗 Car: ${s.car ? `${s.car.emoji} ${s.car.label}` : 'none — !buycar'}`,
        `🔫 Weapon: ${s.weapon ? `${s.weapon.emoji} ${s.weapon.label}` : 'none — !buyweapon'}`,
        `⭐ Wanted: ${s.wanted}/5`,
      ];
      if (s.jailed) lines.push(`⛓️ In jail for ${duration(s.jailRemainingMs)} more (!bribe $500).`);
      await ctx.reply(lines.join('\n'));
    },
  },
];
