'use strict';

/**
 * Settings commands — per-user preferences stored on the user document.
 * Each command reads/writes ctx.user.settings.<key>.
 */

function getSetting(u, key) {
  return (u.settings && u.settings[key] !== undefined) ? u.settings[key] : null;
}

function setSetting(u, key, value) {
  if (!u.settings) u.settings = {};
  u.settings[key] = value;
}

function toggleSetting(u, key) {
  if (!u.settings) u.settings = {};
  u.settings[key] = !u.settings[key];
  return u.settings[key];
}

module.exports = [
  {
    name: 'setlang', aliases: ['setlanguage'], category: 'Settings', cooldown: 3,
    description: 'Set your language code', usage: 'setlang <code>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        const cur = getSetting(ctx.user, 'language');
        await ctx.reply(`🌐 Language: ${cur}\nUsage: ${ctx.prefix}setlang <code> e.g. ${ctx.prefix}setlang en`);
        return;
      }
      setSetting(ctx.user, 'language', String(ctx.args[0]).toLowerCase());
      await ctx.reply(`🌐 Language set to ${ctx.args[0]}.`);
    },
  },
  {
    name: 'settz', aliases: ['settimezone'], category: 'Settings', cooldown: 3,
    description: 'Set your timezone', usage: 'settz <zone>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        const cur = getSetting(ctx.user, 'timezone');
        await ctx.reply(`🕐 Timezone: ${cur}\nUsage: ${ctx.prefix}settz <zone> e.g. ${ctx.prefix}settz UTC`);
        return;
      }
      setSetting(ctx.user, 'timezone', String(ctx.args[0]));
      await ctx.reply(`🕐 Timezone set to ${ctx.args[0]}.`);
    },
  },
  {
    name: 'setcurrency', aliases: ['setcurr'], category: 'Settings', cooldown: 3,
    description: 'Set your currency symbol', usage: 'setcurrency <symbol>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        const cur = getSetting(ctx.user, 'currency');
        await ctx.reply(`💵 Currency: ${cur}\nUsage: ${ctx.prefix}setcurrency <symbol> e.g. ${ctx.prefix}setcurrency $`);
        return;
      }
      setSetting(ctx.user, 'currency', String(ctx.args[0]));
      await ctx.reply(`💵 Currency symbol set to ${ctx.args[0]}.`);
    },
  },
  {
    name: 'setcurrpos', aliases: ['currencypos'], category: 'Settings', cooldown: 3,
    description: 'Set currency position (before/after)', usage: 'setcurrpos <before|after>',
    async execute(ctx) {
      const val = String(ctx.args[0] || '').toLowerCase();
      if (val !== 'before' && val !== 'after') {
        throw new Error(`Usage: ${ctx.prefix}setcurrpos before|after`);
      }
      setSetting(ctx.user, 'currencyPosition', val);
      await ctx.reply(`💵 Currency position set to ${val}.`);
    },
  },
  {
    name: 'setnotif', aliases: ['notifications'], category: 'Settings', cooldown: 3,
    description: 'Toggle notifications on/off', usage: 'setnotif',
    async execute(ctx) {
      const on = toggleSetting(ctx.user, 'notifications');
      await ctx.reply(`𔔡 Notifications ${on ? 'ON' : 'OFF'}.`);
    },
  },
  {
    name: 'setdatefmt', aliases: ['dateformat'], category: 'Settings', cooldown: 3,
    description: 'Set your date format', usage: 'setdatefmt <format>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        const cur = getSetting(ctx.user, 'dateFormat');
        await ctx.reply(`📅 Date format: ${cur}\nUsage: ${ctx.prefix}setdatefmt <format> e.g. ${ctx.prefix}setdatefmt YYYY-MM-DD`);
        return;
      }
      setSetting(ctx.user, 'dateFormat', String(ctx.args[0]));
      await ctx.reply(`📅 Date format set to ${ctx.args[0]}.`);
    },
  },
  {
    name: 'settimefmt', aliases: ['timeformat'], category: 'Settings', cooldown: 3,
    description: 'Set your time format (12 or 24)', usage: 'settimefmt <12|24>',
    async execute(ctx) {
      const val = String(ctx.args[0] || '');
      if (val !== '12' && val !== '24') {
        throw new Error(`Usage: ${ctx.prefix}settimefmt 12|24`);
      }
      setSetting(ctx.user, 'timeFormat', val);
      await ctx.reply(`🕒 Time format set to ${val}-hour.`);
    },
  },
  {
    name: 'setmaxdisplay', aliases: ['maxdisplay'], category: 'Settings', cooldown: 3,
    description: 'Set max items shown in lists', usage: 'setmaxdisplay <number>',
    async execute(ctx) {
      const n = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Max display');
      if (n > 100) throw new Error('Max display must be 100 or less.');
      setSetting(ctx.user, 'maxDisplay', n);
      await ctx.reply(`📊 Max display items set to ${n}.`);
    },
  },
  {
    name: 'setdefaultcat', aliases: ['defaultcat'], category: 'Settings', cooldown: 3,
    description: 'Set your default help category', usage: 'setdefaultcat <category>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        const cur = getSetting(ctx.user, 'defaultCategory');
        await ctx.reply(`📂 Default category: ${cur || 'none'}\nUsage: ${ctx.prefix}setdefaultcat <category>`);
        return;
      }
      setSetting(ctx.user, 'defaultCategory', String(ctx.args[0]));
      await ctx.reply(`📂 Default help category set to ${ctx.args[0]}.`);
    },
  },
  {
    name: 'showxp', aliases: ['hidexp', 'togglexp'], category: 'Settings', cooldown: 3,
    description: 'Toggle XP display on/off', usage: 'showxp',
    async execute(ctx) {
      const on = toggleSetting(ctx.user, 'showXP');
      await ctx.reply(`⭐ XP display ${on ? 'ON' : 'OFF'}.`);
    },
  },
  {
    name: 'setenergynotify', aliases: ['energynotify'], category: 'Settings', cooldown: 3,
    description: 'Toggle low-energy notifications', usage: 'setenergynotify',
    async execute(ctx) {
      const on = toggleSetting(ctx.user, 'energyNotify');
      await ctx.reply(`⚡ Energy notifications ${on ? 'ON' : 'OFF'}.`);
    },
  },
  {
    name: 'setdailyremind', aliases: ['dailyreminder'], category: 'Settings', cooldown: 3,
    description: 'Toggle daily reminder notifications', usage: 'setdailyremind',
    async execute(ctx) {
      const on = toggleSetting(ctx.user, 'dailyReminder');
      await ctx.reply(`📅 Daily reminders ${on ? 'ON' : 'OFF'}.`);
    },
  },
  {
    name: 'settheme', aliases: ['theme'], category: 'Settings', cooldown: 3,
    description: 'Set your theme', usage: 'settheme <name>',
    async execute(ctx) {
      if (!ctx.args[0]) {
        const cur = getSetting(ctx.user, 'theme');
        await ctx.reply(`🎨 Theme: ${cur}\nUsage: ${ctx.prefix}settheme <name> e.g. ${ctx.prefix}settheme dark`);
        return;
      }
      setSetting(ctx.user, 'theme', String(ctx.args[0]));
      await ctx.reply(`🎨 Theme set to ${ctx.args[0]}.`);
    },
  },
  {
    name: 'setfooter', aliases: ['footer'], category: 'Settings', cooldown: 3,
    description: 'Set a custom footer for your cards', usage: 'setfooter <text>',
    async execute(ctx) {
      if (!ctx.rawArgs) {
        const cur = getSetting(ctx.user, 'footerText');
        await ctx.reply(`📝 Footer: ${cur || 'none'}\nUsage: ${ctx.prefix}setfooter <text>`);
        return;
      }
      setSetting(ctx.user, 'footerText', String(ctx.rawArgs).trim().slice(0, 100));
      await ctx.reply(`📝 Footer set.`);
    },
  },
  {
    name: 'setlevelup', aliases: ['levelupnotify'], category: 'Settings', cooldown: 3,
    description: 'Toggle level-up notifications', usage: 'setlevelup',
    async execute(ctx) {
      const on = toggleSetting(ctx.user, 'levelUpNotify');
      await ctx.reply(`⭐ Level-up notifications ${on ? 'ON' : 'OFF'}.`);
    },
  },
  {
    name: 'setbankroll', aliases: ['autobank'], category: 'Settings', cooldown: 3,
    description: 'Auto-deposit a % of daily/work/beg earnings into the bank', usage: 'setbankroll <0-100>',
    async execute(ctx) {
      const n = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Bankroll percent');
      if (n > 100) throw new Error('Bankroll percent must be 0-100.');
      setSetting(ctx.user, 'autobankPct', n);
      await ctx.reply(`🏦 Bankroll set to ${n}% — that share of daily/work/beg earnings sweeps into your bank automatically.`);
    },
  },
  {
    name: 'setanti', aliases: ['antibank', 'antiban'], category: 'Settings', cooldown: 3,
    description: 'Toggle anti-ban safeguards', usage: 'setanti',
    async execute(ctx) {
      const on = toggleSetting(ctx.user, 'antiBan');
      await ctx.reply(`🚫 Anti-ban ${on ? 'ON' : 'OFF'}.`);
    },
  },
  {
    name: 'setreaction', aliases: ['reactions'], category: 'Settings', cooldown: 3,
    description: 'Toggle message reactions', usage: 'setreaction',
    async execute(ctx) {
      const on = toggleSetting(ctx.user, 'reactionEnabled');
      await ctx.reply(`😀 Reactions ${on ? 'ON' : 'OFF'}.`);
    },
  },
];
