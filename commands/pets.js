'use strict';
const cards = require('../src/cards');
const petsSvc = require('../src/services/pets');
const { PET_FOOD_PRICE } = petsSvc;

module.exports = [
  {
    name: 'pets', aliases: ['mypets', 'kennel'], category: 'Pets', cooldown: 3,
    description: 'List your pets (and species you can adopt)', usage: 'pets',
    async execute(ctx) {
      const u = ctx.user;
      const lines = [];
      if (!u.pets || !u.pets.length) {
        lines.push('🐾 You have no pets yet. Adopt one:');
      } else {
        lines.push(`🐾 Your pets (${u.pets.length}/${petsSvc.MAX_PETS}):`);
        u.pets.forEach((p, i) => {
          const sp = petsSvc.SPECIES[p.species];
          lines.push(`${i + 1}. ${sp ? sp.emoji : '🐾'} ${p.name} — ${sp ? sp.label : p.species} Lv.${p.level} • hunger ${p.hunger || 0} • bond ${p.bond || 0}${ctx.svc.pets.activePet(u) === p ? ' ⭐active' : ''}`);
        });
      }
      lines.push('', 'Adoptable:', Object.entries(petsSvc.SPECIES)
        .map(([k, s]) => `${s.emoji} ${k} $${s.price.toLocaleString('en-US')} (${s.tier})`).join(' • '));
      lines.push(`Usage: ${ctx.prefix}adopt <species> [name]`);
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'adopt', aliases: ['adoptpet'], category: 'Pets', cooldown: 3,
    description: 'Adopt a pet', usage: 'adopt <species> [name]',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}adopt <species> [name] — see ${ctx.prefix}pets`);
      const pet = ctx.svc.pets.adopt(ctx.user, ctx.args[0], ctx.args.slice(1).join(' ') || undefined);
      const sp = petsSvc.SPECIES[pet.species];
      await ctx.reply(`${sp.emoji} You adopted ${pet.name} the ${sp.label}! Feed it with ${ctx.prefix}feed and train with ${ctx.prefix}train.`);
    },
  },
  {
    name: 'pet', aliases: ['activepet', 'petinfo'], category: 'Pets', cooldown: 3,
    description: 'Your active pet\'s card/stats', usage: 'pet',
    async execute(ctx) {
      const pet = ctx.svc.pets.activePet(ctx.user);
      if (!pet) throw new Error(`No pet yet — ${ctx.prefix}adopt <species> (see ${ctx.prefix}pets).`);
      const sp = petsSvc.SPECIES[pet.species];
      const st = petsSvc.petStats(pet);
      const text = `${sp.emoji} ${pet.name} — ${sp.label} (${sp.tier}) Lv.${pet.level}\nHP ${st.maxHp} • ATK ${st.atk} • DEF ${st.def}\n🍖 Hunger ${pet.hunger || 0}/100 • 💞 Bond ${pet.bond || 0}\n⚔️ Battles ${pet.battles || 0} • Wins ${pet.wins || 0}`;
      let img = null;
      try { img = cards.renderPet(ctx.user); } catch { img = null; }
      if (img) await ctx.replyAttachment(img, text);
      else await ctx.reply(text);
    },
  },
  {
    name: 'feed', aliases: ['feedpet'], category: 'Pets', cooldown: 2,
    description: 'Feed your active pet (auto-buys food for $50 if you have none)', usage: 'feed',
    async execute(ctx) {
      const pet = ctx.svc.pets.activePet(ctx.user);
      if (!pet) throw new Error(`No pet yet — ${ctx.prefix}adopt <species> (see ${ctx.prefix}pets).`);
      if (ctx.svc.items.countItem(ctx.user, 'pet_food') < 1) {
        if (pet.hunger >= 100) throw new Error(`${pet.name} is already full!`);
        ctx.svc.economy.spendMoney(ctx.user, PET_FOOD_PRICE, 'pet food');
        ctx.svc.items.addItem(ctx.user, 'pet_food', 1);
      }
      ctx.svc.pets.feed(ctx.user);
      await ctx.reply(`🍖 ${pet.name} ate happily. Hunger ${pet.hunger}/100, bond ${pet.bond || 0}.`);
    },
  },
  {
    name: 'train', aliases: ['trainpet'], category: 'Pets', cooldown: 5,
    description: 'Train your active pet (costs energy)', usage: 'train',
    async execute(ctx) {
      const r = ctx.svc.pets.train(ctx.user);
      await ctx.reply(`🏋️ ${r.pet.name} trained and gained ${r.xpGain} XP${r.gained ? ` — LEVEL UP to ${r.level}! 🎉` : `.`} Hunger ${r.pet.hunger}/100.`);
    },
  },
  {
    name: 'petbattle', aliases: ['battlepet', 'petfight'], category: 'Pets', cooldown: 10,
    description: 'Battle a wild pet', usage: 'petbattle',
    async execute(ctx) {
      const r = ctx.svc.pets.battleWild(ctx.user);
      const sp = petsSvc.SPECIES[r.wildSpecies];
      const head = r.win
        ? `🏆 ${r.pet.name} beat a wild Lv.${r.wildLevel} ${sp.label}!`
        : `💀 A wild Lv.${r.wildLevel} ${sp.label} beat ${r.pet.name}...`;
      await ctx.reply(`${head} (${r.rounds} rounds)\n+${r.xpGain} pet XP${r.loot ? ` • found ${ctx.svc.items.nameOf(r.loot)}!` : ''}\n🍖 Hunger ${r.pet.hunger}/100`);
    },
  },
  {
    name: 'petset', aliases: ['setpet'], category: 'Pets', cooldown: 2,
    description: 'Make a pet your active one', usage: 'petset <number>',
    async execute(ctx) {
      const pet = ctx.svc.pets.setActive(ctx.user, ctx.args[0]);
      await ctx.reply(`⭐ ${pet.name} is now your active pet.`);
    },
  },
];
