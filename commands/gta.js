'use strict';
const gta = require('../src/services/gta');
const { formatMoney, duration } = require('../src/core/helpers');
const cards = require('../src/cards');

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
      const img = await cards.renderCrime(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.success ? `🚨 Crime pays! You grabbed $${formatMoney(r.pay)}.` : `🚔 The job went wrong.${jailText(r)}`);
      } else {
        if (r.success) {
          await ctx.reply(`🚨 Crime pays! You grabbed $${formatMoney(r.pay)}.\n⭐ Wanted level: ${r.wanted} (more wanted = easier to catch, !bribe to clear it)`);
        } else {
          await ctx.reply(`🚔 The job went wrong.${jailText(r)}`);
        }
      }
    },
  },
  {
    name: 'heist', aliases: ['bankrob'], category: 'GTA', cooldown: 30,
    description: 'Hit a big target — huge payout, double jail time if caught', usage: 'heist',
    async execute(ctx) {
      const r = ctx.svc.gta.heist(ctx.user);
      const img = await cards.renderHeist(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.success ? `💰 HEIST SUCCESS! $${formatMoney(r.pay)}${r.gems ? ` + ${r.gems}💎` : ''}!` : `🚔 Heist failed! Fined $${formatMoney(r.fine)}.${jailText(r)}`);
      } else {
        if (r.success) {
          await ctx.reply(`💰 HEIST SUCCESS! $${formatMoney(r.pay)}${r.gems ? ` + ${r.gems}💎` : ''}!\n⭐ Wanted level: ${r.wanted}`);
        } else {
          await ctx.reply(`🚔 Heist failed! Fined $${formatMoney(r.fine)}.${jailText(r)}`);
        }
      }
    },
  },
  {
    name: 'startheist', aliases: ['heiststart', 'crewheist'], category: 'GTA', cooldown: 60,
    description: 'Start a multiplayer heist — up to 10 players can join, starts in 10 seconds', usage: 'startheist',
    async execute(ctx) {
      const h = ctx.engine.startHeist(ctx.threadID, ctx.user);
      const lines = [
        `💰 Multiplayer heist started by ${ctx.user.name}!`,
        `💵 Entry fee: $${formatMoney(h.entry)} per player`,
        `👥 Crew: ${h.participants.length}/${h.maxPlayers}`,
        `⏳ Heist starts in ${Math.ceil((h.startAt - Date.now()) / 1000)} seconds — use ${ctx.prefix}joinheist to join!`,
        `🔒 Max ${h.maxPlayers} players. Money is split on success; jail risk on failure.`,
      ];
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'joinheist', aliases: ['heistjoin', 'crewjoin'], category: 'GTA', cooldown: 10,
    description: 'Join the forming multiplayer heist in this chat', usage: 'joinheist',
    async execute(ctx) {
      const r = ctx.engine.joinHeist(ctx.threadID, ctx.user);
      const h = ctx.engine.getHeist(ctx.threadID);
      const lines = [
        `👥 ${ctx.user.name} joined the heist crew!`,
        `💵 Entry fee: $${formatMoney(h.entry)} paid`,
        `👥 Crew: ${r.participants}/${h.maxPlayers}`,
        `⏳ Waiting for more crew... (${h.maxPlayers - r.participants} more spots)`,
      ];
      if (r.participants >= h.maxPlayers) {
        lines.push('🔒 Crew is full — heist will start shortly.');
      } else {
        lines.push(`⏳ Waiting for more crew... (${h.maxPlayers - r.participants} more spots)`);
      }
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'heiststatus', aliases: ['heists', 'crew'], category: 'GTA', cooldown: 3,
    description: 'Check the current heist lobby status', usage: 'heiststatus',
    async execute(ctx) {
      const h = ctx.engine.getHeist(ctx.threadID);
      if (!h) { await ctx.reply('No heist is forming in this chat. Start one with !startheist.'); return; }
      const now = Date.now();
      const secsLeft = Math.ceil((h.startAt - now) / 1000);
      const lines = [
        `💰 Heist lobby forming in this chat`,
        `💵 Entry fee: $${formatMoney(h.entry)} per player`,
        `👥 Crew: ${h.participants.length}/${h.maxPlayers}`,
        h.participants.map((p) => `  • ${p.name}`).join('\n'),
      ];
      if (secsLeft > 0) {
        lines.push(`⏳ Starts in ${secsLeft} seconds — use ${ctx.prefix}joinheist to join!`);
      } else {
        lines.push(`⏳ Heist should start any moment…`);
      }
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'race', aliases: ['streetrace'], category: 'GTA', cooldown: 10,
    description: 'Street race your car for $350 ($100 entry)', usage: 'race',
    async execute(ctx) {
      const r = ctx.svc.gta.race(ctx.user);
      const img = await cards.renderRace(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🏁 You won the race! +$${formatMoney(r.payout)} (better cars win more often — !buycar).` : '🏁 You lost the race and the $100 entry fee. Upgrade your ride with !buycar.');
      } else {
        await ctx.reply(r.win
          ? `🏁 You won the race! +$${formatMoney(r.payout)} (better cars win more often — !buycar).`
          : '🏁 You lost the race and the $100 entry fee. Upgrade your ride with !buycar.');
      }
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
      const img = cards.renderGarage(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🚗 Car: ${s.car ? `${s.car.emoji} ${s.car.label}` : 'none'} • 🔫 Weapon: ${s.weapon ? `${s.weapon.emoji} ${s.weapon.label}` : 'none'} • ⭐ Wanted: ${s.wanted}/5`);
      } else {
        const lines = [
          `🚗 Car: ${s.car ? `${s.car.emoji} ${s.car.label}` : 'none — !buycar'}`,
          `🔫 Weapon: ${s.weapon ? `${s.weapon.emoji} ${s.weapon.label}` : 'none — !buyweapon'}`,
          `⭐ Wanted: ${s.wanted}/5`,
        ];
        if (s.jailed) lines.push(`⛓️ In jail for ${duration(s.jailRemainingMs)} more (!bribe $500).`);
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'carsell', aliases: ['sellcar'], category: 'GTA', cooldown: 3,
    description: 'Sell your current car for 50% of its price', usage: 'carsell',
    async execute(ctx) {
      const r = ctx.svc.gta.sellCar(ctx.user);
      await ctx.reply(`🚗 Sold your ${r.label} for $${formatMoney(r.payout)}! 💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'wanted', aliases: ['wantedlevel'], category: 'GTA', cooldown: 3,
    description: 'Check your wanted level and jail status', usage: 'wanted',
    async execute(ctx) {
      const u = ctx.user;
      const now = Date.now();
      const jailed = gta.isJailed(u, now);
      const remaining = jailed ? duration(Math.max(0, (u.jailUntil || 0) - now)) : 'none';
      await ctx.reply(
        `👮 Wanted level: ${u.wanted || 0}/5\n` +
        `⛓️ Jailed: ${jailed ? 'YES — ' + remaining : 'No'}\n` +
        `${jailed ? `!bribe ($500) to walk free.` : 'You are clean.'}`
      );
    },
  },
  {
    name: 'jail', aliases: ['jailstatus'], category: 'GTA', cooldown: 3,
    description: 'Check your jail status', usage: 'jail',
    async execute(ctx) {
      const u = ctx.user;
      const now = Date.now();
      if (!gta.isJailed(u, now)) { await ctx.reply('✅ You are not in jail.'); return; }
      await ctx.reply(`⛓️ You're in jail for ${duration(Math.max(0, (u.jailUntil || 0) - now))} more. !bribe ($500) to walk free.`);
    },
  },
  {
    name: 'police', aliases: ['cops'], category: 'GTA', cooldown: 3,
    description: 'Bribe the police to clear jail or wanted level', usage: 'police',
    async execute(ctx) {
      const r = ctx.svc.gta.bribe(ctx.user);
      await ctx.reply(r.freedFromJail
        ? `🚔 Bribed the police — out of jail for $${formatMoney(r.cost)}. Stay clean!`
        : `🚔 Paid $${formatMoney(r.cost)} to clear your wanted level.`);
    },
  },
  {
    name: 'weaponshop', aliases: ['gunshop', 'armory'], category: 'GTA', cooldown: 3,
    description: 'Buy a weapon (better crime/heist odds, more RPG attack)', usage: 'weaponshop <weapon>',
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
    name: 'armor', aliases: ['buyarmor'], category: 'GTA', cooldown: 3,
    description: 'Buy armor (reduces wanted gain, protects in battles)', usage: 'armor <light|medium|heavy>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        throw new Error(`Armor: ${Object.entries(gta.ARMOR).map(([k, a]) => `${a.emoji}${k} $${formatMoney(a.price)}`).join(' • ')}`);
      }
      const r = ctx.svc.gta.buyArmor(ctx.user, ctx.args[0]);
      const a = gta.ARMOR[r.type];
      await ctx.reply(`${a.emoji} You equipped ${a.label} for $${formatMoney(a.price)}!\n🛡️ Wanted reduction ${(a.wantedReduction * 100).toFixed(0)}% • Battle defense +${a.battleDef}.\n💵 Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'health', aliases: ['hospital'], category: 'GTA', cooldown: 3,
    description: 'Heal to full HP at the hospital (costs cash)', usage: 'health',
    async execute(ctx) {
      const r = ctx.svc.rpg.heal(ctx.user);
      await ctx.reply(`🏥 Hospital visit: healed for $${formatMoney(r.cost)}. HP ${r.hp}/${r.maxHp}.`);
    },
  },
  {
    name: 'drive', aliases: ['mycar', 'vehicle'], category: 'GTA', cooldown: 3,
    description: 'Show your car, weapon, armor and wanted status', usage: 'drive',
    async execute(ctx) {
      const s = ctx.svc.gta.garageStatus(ctx.user);
      const lines = [
        `🚗 Car: ${s.car ? `${s.car.emoji} ${s.car.label}` : 'none — !buycar'}`,
        `🔫 Weapon: ${s.weapon ? `${s.weapon.emoji} ${s.weapon.label}` : 'none — !buyweapon'}`,
        `🛡️ Armor: ${ctx.user.armor ? gta.ARMOR[ctx.user.armor].emoji + ' ' + gta.ARMOR[ctx.user.armor].label : 'none — !armor'}`,
        `⭐ Wanted: ${s.wanted}/5`,
      ];
      if (s.jailed) lines.push(`⛓️ In jail for ${duration(s.jailRemainingMs)} more (!bribe $500).`);
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'racing', aliases: ['racecar'], category: 'GTA', cooldown: 10,
    description: 'Street race your car for $350 ($100 entry)', usage: 'racing',
    async execute(ctx) {
      const r = ctx.svc.gta.race(ctx.user);
      const img = await cards.renderRace(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🏁 You won the race! +$${formatMoney(r.payout)} (better cars win more often — !buycar).` : '🏁 You lost the race and the $100 entry fee. Upgrade your ride with !buycar.');
      } else {
        await ctx.reply(r.win
          ? `🏁 You won the race! +$${formatMoney(r.payout)} (better cars win more often — !buycar).`
          : '🏁 You lost the race and the $100 entry fee. Upgrade your ride with !buycar.');
      }
    },
  },
  {
    name: 'dragrace', aliases: ['drag'], category: 'GTA', cooldown: 10,
    description: 'Drag race — $200 entry, $700 payout', usage: 'dragrace',
    async execute(ctx) {
      const r = ctx.svc.gta.dragrace(ctx.user);
      const img = await cards.renderRace(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🏎️ Drag race win! +$${formatMoney(r.payout)}!` : `🏎️ Drag race lost — $${formatMoney(r.entry)} entry fee gone.`);
      } else {
        await ctx.reply(r.win
          ? `🏎️ Drag race win! +$${formatMoney(r.payout)}!`
          : `🏎️ Drag race lost — $${formatMoney(r.entry)} entry fee gone.`);
      }
    },
  },
  {
    name: 'drift', aliases: ['drifting'], category: 'GTA', cooldown: 10,
    description: 'Drift race — $150 entry, $500 payout', usage: 'drift',
    async execute(ctx) {
      const r = ctx.svc.gta.drift(ctx.user);
      const img = await cards.renderRace(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, r.win ? `🌪️ Drift win! +$${formatMoney(r.payout)}!` : `🌪️ Drift failed — $${formatMoney(r.entry)} entry fee gone.`);
      } else {
        await ctx.reply(r.win
          ? `🌪️ Drift win! +$${formatMoney(r.payout)}!`
          : `🌪️ Drift failed — $${formatMoney(r.entry)} entry fee gone.`);
      }
    },
  },
  {
    name: 'racestats', aliases: ['racestat'], category: 'GTA', cooldown: 3,
    description: 'Your racing statistics', usage: 'racestats',
    async execute(ctx) {
      const u = ctx.user;
      const races = u.stats.races || 0;
      const wins = u.stats.raceWins || 0;
      const winRate = races ? ((wins / races) * 100).toFixed(1) : '0';
      await ctx.reply(`🏁 Races: ${races} • Wins: ${wins} • Win rate: ${winRate}%`);
    },
  },
  {
    name: 'vehicleinfo', aliases: ['carinfo'], category: 'GTA', cooldown: 3,
    description: 'Detailed info about your current car', usage: 'vehicleinfo',
    async execute(ctx) {
      if (!ctx.user.car) { await ctx.reply('🚗 You own no car. Buy one with !buycar.'); return; }
      const car = gta.CARS[ctx.user.car];
      await ctx.reply(`${car.emoji} ${car.label} — Price: $${formatMoney(car.price)} (you own it)`);
    },
  },
  {
    name: 'vehiclecollection', aliases: ['mycars', 'garagefull'], category: 'GTA', cooldown: 3,
    description: 'Show all cars available and which you own', usage: 'vehiclecollection',
    async execute(ctx) {
      const lines = Object.entries(gta.CARS).map(([key, c]) => {
        const owned = ctx.user.car === key ? ' ⭐ OWNED' : '';
        return `${c.emoji} ${c.label} — $${formatMoney(c.price)}${owned}`;
      });
      await ctx.reply(`🚗 Vehicle collection:\n${lines.join('\n')}\nBuy with !buycar <model>, sell with !carsell.`);
    },
  },
  {
    name: 'criminalrecord', aliases: ['record', 'rapSheet'], category: 'GTA', cooldown: 3,
    description: 'Your criminal record — crimes, heists, wanted level', usage: 'criminalrecord',
    async execute(ctx) {
      const rec = ctx.svc.gta.criminalRecord(ctx.user);
      const now = Date.now();
      const jailed = rec.jailed ? ' — CURRENTLY JAILED' : '';
      await ctx.reply(
        `📋 Criminal Record:\n` +
        `⭐ Wanted: ${rec.wanted}/5${jailed}\n` +
        `🚔 Crimes committed: ${rec.crimes}\n` +
        `💰 Heists: ${rec.heists}\n` +
        `💼 GTA jobs: ${rec.gtaJobs}\n` +
        `🚓 Times jailed: ${rec.jailedCount}\n` +
        `🏁 Races: ${rec.races} • Wins: ${rec.raceWins}`
      );
    },
  },
  {
    name: 'missions', aliases: ['mission'], category: 'GTA', cooldown: 3,
    description: 'GTA street missions — bonus cash for completing objectives', usage: 'missions',
    async execute(ctx) {
      const u = ctx.user;
      const lines = ['🎯 GTA Street Missions:'];
      lines.push('  🚕 Complete 5 taxi jobs → +$500 bonus');
      lines.push('  🚨 Commit 10 crimes → +$1,000 bonus');
      lines.push('  🏁 Win 5 races → +$750 bonus');
      lines.push('  💰 Pull off 3 heists → +$2,000 bonus');
      lines.push('Progress is tracked automatically. Claim bonuses with !daily / !weekly as you play.');
      await ctx.reply(lines.join('\n'));
    },
  },
];
