'use strict';
const cards = require('../src/cards');
const petsSvc = require('../src/services/pets');
const { formatMoney, bar } = require('../src/core/helpers');
const { PET_FOOD_PRICE, WATER_PRICE, RENAME_PRICE, HOTEL_PRICE } = petsSvc;

function sp(pet) { return petsSvc.SPECIES[pet.species] || petsSvc.SPECIES.cat; }

function targetUser(ctx, verb) {
  const id = ctx.targetID();
  if (!id) throw new Error(`Tag someone (or reply to their message) to ${verb}: ${ctx.prefix}${verb} @tag`);
  return ctx.store.getUser(id, ctx.targetName('them'));
}

function petLine(ctx) {
  const pet = ctx.svc.pets.activePet(ctx.user);
  if (!pet) throw new Error(`No pet yet — ${ctx.prefix}adopt <species> (see ${ctx.prefix}pets).`);
  return pet;
}

module.exports = [
  {
    name: 'pets', aliases: ['mypets', 'kennel', 'petlist'], category: 'Pets', cooldown: 3,
    description: 'List all your pets including dead ones', usage: 'pets',
    async execute(ctx) {
      const u = ctx.user;
      const lines = [];
      if (!u.pets || !u.pets.length) {
        lines.push('🐾 You have no pets yet. Adopt one:');
      } else {
        lines.push(`🐾 Your pets (${u.pets.length}/${petsSvc.MAX_PETS}):`);
        u.pets.forEach((p, i) => {
          const s = sp(p);
          const active = ctx.svc.pets.activePet(u) === p ? ' ⭐active' : '';
          const deadTag = p.dead ? ' ⚰️DEAD' : '';
          lines.push(`${i + 1}. ${s.emoji} ${p.name} — ${s.label} Lv.${p.level} • hunger ${p.hunger || 0} • thirst ${p.thirst ?? 100} • bond ${p.bond || 0}${p.sick ? ' 🤒SICK' : ''}${deadTag}${active}`);
        });
      }
      lines.push('', 'Adoptable:', Object.entries(petsSvc.SPECIES)
        .filter(([, s]) => s.price > 0)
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
      const s = sp(pet);
      await ctx.reply(`${s.emoji} You adopted ${pet.name} the ${s.label} (trait: ${pet.trait})! Feed it with ${ctx.prefix}feed, water with ${ctx.prefix}water, train with ${ctx.prefix}train.`);
    },
  },
  {
    name: 'pet', aliases: ['activepet', 'petinfo', 'petstats', 'petlevel', 'petexp', 'petbond'], category: 'Pets', cooldown: 3,
    description: 'Your active pet\'s card/stats', usage: 'pet',
    async execute(ctx) {
      const pet = petLine(ctx);
      const s = sp(pet);
      const st = petsSvc.petStats(pet);
      const evo = petsSvc.EVOLUTIONS[pet.species];
      const text = [
        `${s.emoji} ${pet.name} — ${s.label} (${s.tier}) Lv.${pet.level} • trait: ${pet.trait || '—'}${pet.costume ? ` • wearing ${pet.costume}` : ''}${pet.sick ? ' • 🤒 SICK — !petheal' : ''}`,
        `HP ${st.maxHp} • ATK ${st.atk} • DEF ${st.def}`,
        `🍖 Hunger ${pet.hunger || 0}/100 • 💧 Thirst ${pet.thirst ?? 100}/100 • 😊 Mood ${pet.mood ?? 70}/100 • ⚡ Energy ${Math.floor(pet.energy || 0)}/100 • 💞 Bond ${pet.bond || 0}`,
        `⚔️ Battles ${pet.battles || 0} • Wins ${pet.wins || 0}${pet.rebirths ? ` • ♻️ Rebirths ${pet.rebirths}` : ''}${pet.fusions ? ` • 🔀 Fusions ${pet.fusions}` : ''}`,
        pet.tricks && pet.tricks.length ? `🎪 Tricks: ${pet.tricks.join(', ')}` : `🎪 Tricks: none yet — teach one with !pettrick`,
        evo ? `🧬 Evolves at Lv.${evo.level} into ${petsSvc.SPECIES[evo.to].label} (!petevolve)` : '🧬 Fully evolved!',
      ].join('\n');
      let img = null;
      try { img = cards.renderPet(ctx.user); } catch { img = null; }
      if (img) await ctx.replyAttachment(img, text);
      else await ctx.reply(text);
    },
  },
  {
    name: 'feed', aliases: ['feedpet', 'petfeed'], category: 'Pets', cooldown: 2,
    description: 'Feed your active pet (auto-buys food for $50 if you have none)', usage: 'feed',
    async execute(ctx) {
      const pet = petLine(ctx);
      if (ctx.svc.items.countItem(ctx.user, 'pet_food') < 1) {
        if (pet.hunger >= 100) throw new Error(`${pet.name} is already full!`);
        ctx.svc.economy.spendMoney(ctx.user, PET_FOOD_PRICE, 'pet food');
        ctx.svc.items.addItem(ctx.user, 'pet_food', 1);
      }
      ctx.svc.pets.feed(ctx.user);
      await ctx.reply(`🍖 ${pet.name} ate happily. Hunger ${pet.hunger}/100, thirst ${pet.thirst}/100, bond ${pet.bond || 0}.`);
    },
  },
  {
    name: 'water', aliases: ['givewater'], category: 'Pets', cooldown: 2,
    description: 'Give your pet water (auto-buys a bottle for $10 if you have none)', usage: 'water',
    async execute(ctx) {
      const pet = petLine(ctx);
      if (ctx.svc.items.countItem(ctx.user, 'water') < 1) {
        if (pet.thirst >= 100) throw new Error(`${pet.name} is fully hydrated.`);
        ctx.svc.economy.spendMoney(ctx.user, WATER_PRICE, 'a water bottle');
        ctx.svc.items.addItem(ctx.user, 'water', 1);
      }
      ctx.svc.pets.giveWater(ctx.user);
      await ctx.reply(`💧 ${pet.name} drank happily. Thirst ${pet.thirst}/100.`);
    },
  },
  {
    name: 'play', aliases: ['petplay', 'petbonding'], category: 'Pets', cooldown: 15,
    description: 'Play with your pet (+mood, +bond, costs a little energy)', usage: 'play',
    async execute(ctx) {
      const pet = ctx.svc.pets.play(ctx.user);
      await ctx.reply(`🎾 You played with ${pet.name}! Mood ${pet.mood}/100, bond ${pet.bond || 0}. It worked up a thirst (${pet.thirst}/100) — !water soon.`);
    },
  },
  {
    name: 'train', aliases: ['trainpet', 'pettrain'], category: 'Pets', cooldown: 5,
    description: 'Train your active pet (costs energy)', usage: 'train',
    async execute(ctx) {
      const r = ctx.svc.pets.train(ctx.user);
      await ctx.reply(`🏋️ ${r.pet.name} trained and gained ${r.xpGain} XP${r.gained ? ` — LEVEL UP to ${r.level}! 🎉` : `.`} Hunger ${r.pet.hunger}/100, thirst ${r.pet.thirst}/100.`);
    },
  },
  {
    name: 'petbattle', aliases: ['battlepet', 'petfight'], category: 'Pets', cooldown: 10,
    description: 'Battle a wild pet', usage: 'petbattle',
    async execute(ctx) {
      const r = ctx.svc.pets.battleWild(ctx.user);
      const s = petsSvc.SPECIES[r.wildSpecies];
      const head = r.win
        ? `🏆 ${r.pet.name} beat a wild Lv.${r.wildLevel} ${s.label}!`
        : `💀 A wild Lv.${r.wildLevel} ${s.label} beat ${r.pet.name}...`;
      await ctx.reply(`${head} (${r.rounds} rounds)\n+${r.xpGain} pet XP${r.loot ? ` • found ${ctx.svc.items.nameOf(r.loot)}!` : ''}\n🍖 Hunger ${r.pet.hunger}/100 • 💧 Thirst ${r.pet.thirst}/100`);
    },
  },
  {
    name: 'petset', aliases: ['setpet', 'petselect'], category: 'Pets', cooldown: 2,
    description: 'Make a pet your active one', usage: 'petset <number>',
    async execute(ctx) {
      const pet = ctx.svc.pets.setActive(ctx.user, ctx.args[0]);
      await ctx.reply(`⭐ ${pet.name} is now your active pet.`);
    },
  },
  {
    name: 'petcare', aliases: ['care', 'petmood', 'petenergy'], category: 'Pets', cooldown: 3,
    description: 'Full care check: hunger, thirst, mood, energy, bond + what to do', usage: 'petcare',
    async execute(ctx) {
      const c = ctx.svc.pets.careStatus(ctx.user);
      const p = c.pet;
      const lines = [
        `🩺 ${p.name}'s care check${c.sick ? ' — 🤒 SICK!' : ''}`,
        `🍖 Hunger ${bar(p.hunger, 100, 10)} ${p.hunger}/100`,
        `💧 Thirst ${bar(p.thirst, 100, 10)} ${p.thirst}/100`,
        `😊 Mood ${bar(p.mood, 100, 10)} ${p.mood}/100`,
        `⚡ Pet energy ${bar(Math.floor(p.energy || 0), 100, 10)} ${Math.floor(p.energy || 0)}/100 (regens 1/min)`,
        `💞 Bond ${p.bond || 0} • ⭐ Lv.${p.level} (${c.xpInto}/${c.xpNext} XP to next)`,
        p.costume ? `👗 Wearing: ${p.costume}` : '👗 Costume: none (!petcostume)',
      ];
      lines.push(c.needs.length ? `\n⚠️ Needs: ${c.needs.join(' • ')}` : '\n✅ All good — happy, healthy pet!');
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'petname', aliases: ['renamepet'], category: 'Pets', cooldown: 3,
    description: `Rename your active pet ($${RENAME_PRICE})`, usage: 'petname <new name>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}petname <new name> ($${RENAME_PRICE})`);
      const pet = ctx.svc.pets.rename(ctx.user, ctx.rawArgs);
      await ctx.reply(`🏷️ Your pet is now called ${pet.name}!`);
    },
  },
  {
    name: 'petshop', aliases: ['petstore'], category: 'Pets', cooldown: 3,
    description: 'Pet supplies shop: food, water, toys, medicine, costumes', usage: 'petshop',
    async execute(ctx) {
      const lines = ['🛒 Pet Shop — buy with !petbuy <item> [qty]:'];
      for (const [key, def] of Object.entries(petsSvc.PET_ITEMS)) {
        const have = ctx.svc.items.countItem(ctx.user, key);
        lines.push(`${def.emoji} ${key} — $${formatMoney(def.price)}${def.costume ? ' (costume)' : ''}${have ? ` • you have ${have}` : ''}`);
      }
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'petbuy', aliases: ['buypetitem'], category: 'Pets', cooldown: 3,
    description: 'Buy a pet supply', usage: 'petbuy <item> [qty]',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}petbuy <item> [qty] — see ${ctx.prefix}petshop`);
      const r = ctx.svc.pets.buyPetItem(ctx.user, ctx.args[0], ctx.args[1] || 1);
      const def = petsSvc.PET_ITEMS[r.item];
      await ctx.reply(`🛍️ Bought ${r.qty} x ${def.emoji} ${def.label} for $${formatMoney(r.total)}. Wallet: $${formatMoney(r.money)}`);
    },
  },
  {
    name: 'petgift', aliases: ['giftpet'], category: 'Pets', cooldown: 5,
    description: 'Gift your active pet to a tagged/replied user', usage: 'petgift @tag',
    async execute(ctx) {
      const target = targetUser(ctx, 'petgift');
      const pet = ctx.svc.pets.giftPet(ctx.user, target);
      const img = await cards.renderPetGift(ctx.user, target, pet);
      if (img) {
        await ctx.replyAttachment(img, `🎁 You gifted ${pet.name} to ${target.name}! Take good care of it.`);
      } else {
        await ctx.reply(`🎁 You gifted ${pet.name} to ${target.name}! Take good care of it.`);
      }
    },
  },
  {
    name: 'petbreed', aliases: ['breedpet'], category: 'Pets', cooldown: 30,
    description: 'Breed your active pet with a tagged user\'s pet ($1000 fee) — baby inherits species/trait', usage: 'petbreed @tag [baby name]',
    async execute(ctx) {
      const target = targetUser(ctx, 'petbreed');
      const hasMention = ctx.event.mentions && Object.keys(ctx.event.mentions).length > 0;
      const babyName = hasMention ? ctx.args.slice(1).join(' ') : ctx.rawArgs;
      const { baby, mine, theirs } = ctx.svc.pets.breed(ctx.user, target, babyName || undefined);
      const s = sp(baby);
      const img = await cards.renderPetBreed(ctx.user, target, mine, theirs, baby);
      if (img) {
        await ctx.replyAttachment(img, `🐣 ${mine.name} + ${theirs.name} had a baby: ${s.emoji} ${baby.name} the ${s.label} (trait: ${baby.trait})!\nFee $${formatMoney(petsSvc.BREED_FEE)} paid. Feed/trains: !feed, !train, !water.`);
      } else {
        await ctx.reply(`🐣 ${mine.name} + ${theirs.name} had a baby: ${s.emoji} ${baby.name} the ${s.label} (trait: ${baby.trait})!\nFee $${formatMoney(petsSvc.BREED_FEE)} paid. Feed/trains: !feed, !train, !water.`);
      }
    },
  },
  {
    name: 'petheal', aliases: ['healpet', 'petdoctor', 'petmedicine'], category: 'Pets', cooldown: 5,
    description: 'Heal/cure your pet (uses medicine if you have it, else $120 vet)', usage: 'petheal',
    async execute(ctx) {
      const r = ctx.svc.pets.heal(ctx.user);
      await ctx.reply(r.usedMedicine
        ? `💊 ${r.pet.name} took its medicine and is feeling much better! Hunger ${r.pet.hunger}, thirst ${r.pet.thirst}, mood ${r.pet.mood}.`
        : `🩺 The vet treated ${r.pet.name} for $${formatMoney(r.paid)}. Hunger ${r.pet.hunger}, thirst ${r.pet.thirst}, mood ${r.pet.mood}.`);
    },
  },
  {
    name: 'petwalk', aliases: ['walkpet'], category: 'Pets', cooldown: 20,
    description: 'Walk your pet (+mood/bond, may find things)', usage: 'petwalk',
    async execute(ctx) {
      const r = ctx.svc.pets.walk(ctx.user);
      const lines = [`🚶 You walked ${r.pet.name}. Mood ${r.pet.mood}/100, bond ${r.pet.bond || 0}.`];
      if (r.find) lines.push(r.find.type === 'item' ? `🔎 ${r.pet.name} found: ${r.find.name}!` : `🔎 ${r.pet.name} dug up $${formatMoney(r.find.money)}!`);
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'pettrick', aliases: ['trickpet'], category: 'Pets', cooldown: 10,
    description: 'Teach your pet a new trick, or watch it perform a known one', usage: 'pettrick',
    async execute(ctx) {
      const r = ctx.svc.pets.trick(ctx.user);
      if (r.learned) await ctx.reply(`🎪 ${r.pet.name} learned a new trick: it ${r.learned}! (${r.pet.tricks.length} known)`);
      else await ctx.reply(`🎪 ${r.pet.name} ${r.performed}! (${r.pet.tricks.length} tricks known — !pet to list)`);
    },
  },
  {
    name: 'pettoy', aliases: ['toy', 'usetoy'], category: 'Pets', cooldown: 5,
    description: 'Use a toy (ball/bone) on your pet — big mood/bond boost', usage: 'pettoy [ball|bone]',
    async execute(ctx) {
      const r = ctx.svc.pets.toy(ctx.user, ctx.args[0] || null);
      await ctx.reply(`🧸 ${r.pet.name} loved the ${r.toy === 'ball' ? '🎾 ball' : '🦴 bone'}! Mood ${r.pet.mood}/100, bond ${r.pet.bond || 0}.`);
    },
  },
  {
    name: 'pettrade', aliases: ['tradepet'], category: 'Pets', cooldown: 10,
    description: 'Trade active pets with a tagged/replied user (instant swap)', usage: 'pettrade @tag',
    async execute(ctx) {
      const target = targetUser(ctx, 'pettrade');
      const r = ctx.svc.pets.tradePets(ctx.user, target);
      const img = await cards.renderPetTrade(ctx.user, target, r.mine, r.theirs);
      if (img) {
        await ctx.replyAttachment(img, `🤝 Trade complete! You now have ${r.mine.name}; ${target.name} now has ${r.theirs.name}.`);
      } else {
        await ctx.reply(`🤝 Trade complete! You now have ${r.mine.name}; ${target.name} now has ${r.theirs.name}.`);
      }
    },
  },
  {
    name: 'petinventory', aliases: ['petitems', 'petbag'], category: 'Pets', cooldown: 3,
    description: 'Your pet supplies (food, water, toys, medicine, costumes)', usage: 'petinventory',
    async execute(ctx) {
      const inv = ctx.svc.pets.petInventory(ctx.user);
      if (!inv.length) { await ctx.reply(`🎒 No pet supplies. Visit the shop: ${ctx.prefix}petshop`); return; }
      await ctx.reply(`🎒 Pet supplies:\n${inv.map((e) => `• ${e.emoji} ${e.label} x${e.qty}`).join('\n')}`);
    },
  },
  {
    name: 'petquest', aliases: ['petdaily'], category: 'Pets',
    description: 'Today\'s pet quest — use "petquest claim" to collect', usage: 'petquest [claim]',
    async execute(ctx) {
      if (String(ctx.args[0] || '').toLowerCase() === 'claim') {
        const r = ctx.svc.pets.claimPetQuest(ctx.user);
        await ctx.reply(`🎁 Pet quest complete: "${r.quest.label}"\n+$${formatMoney(r.rewardMoney)} and +40 pet XP for ${r.pet.name}! Wallet: $${formatMoney(r.money)}`);
        return;
      }
      const { quest } = ctx.svc.pets.petQuestStatus(ctx.user);
      const state = quest.claimed ? '✅ claimed today' : quest.done ? `🎁 DONE — ${ctx.prefix}petquest claim` : '';
      await ctx.reply(`📜 Pet quest (${quest.date}): ${quest.label}\n${bar(quest.progress, quest.target, 12)} ${quest.progress}/${quest.target} • reward $${formatMoney(quest.rewardMoney)} + 40 pet XP${state ? ` • ${state}` : ''}`);
    },
  },
  {
    name: 'petrank', aliases: ['rankpet', 'petmuseum', 'petchampion'], category: 'Pets', cooldown: 5,
    description: 'Top pets leaderboard (level, xp, bond, wins)', usage: 'petrank',
    async execute(ctx) {
      const rows = ctx.svc.pets.petRank(ctx.store.allUsers());
      if (!rows.length) { await ctx.reply('No pets registered yet — !adopt to enter the ranks!'); return; }
      const pics = {};
      for (const r of rows.slice(0, 10)) {
        const u = ctx.store.allUsers().find((x) => x.name === r.ownerName);
        if (u) pics[u.id] = await cards.fetchProfilePic(u.id);
      }
      const img = await cards.renderPetRank(rows, ctx.user.name, pics);
      if (img) {
        await ctx.replyAttachment(img, `🏆 Top Pets — #1 ${rows[0].emoji} ${rows[0].petName} by ${rows[0].ownerName} — Champion pet rules the kennel!`);
      } else {
        const lines = rows.map((r) => `${r.rank}. ${r.emoji} ${r.petName} (${r.label} Lv.${r.level}, ${r.wins} wins) — ${r.ownerName}`);
        await ctx.reply(`🏆 Top Pets:\n${lines.join('\n')}\n👑 Champion: ${rows[0].emoji} ${rows[0].petName}!`);
      }
    },
  },
  {
    name: 'petrescue', aliases: ['rescuepet', 'stray'], category: 'Pets', cooldown: 60,
    description: 'Search for a stray pet to rescue (free, 45% chance)', usage: 'petrescue',
    async execute(ctx) {
      const r = ctx.svc.pets.rescue(ctx.user);
      if (!r.found) { await ctx.reply('🔎 You searched the streets but found no strays today. Try again soon.'); return; }
      const s = sp(r.pet);
      await ctx.reply(`🎉 You rescued ${r.pet.name}! ${s.emoji} A ${s.label} (trait: ${r.pet.trait}) joins your kennel. Feed it: !feed`);
    },
  },
  {
    name: 'petrelease', aliases: ['releasepet', 'setfree'], category: 'Pets', cooldown: 5,
    description: 'Release your active pet forever (rehome fee paid)', usage: 'petrelease confirm',
    async execute(ctx) {
      const pet = petLine(ctx);
      const r = ctx.svc.pets.release(ctx.user, ctx.args[0]);
      await ctx.reply(`👋 ${r.pet.name} was rehomed safely (+$${formatMoney(r.fee)}). You now have ${ctx.user.pets.length} pet(s).`);
    },
  },
  {
    name: 'petrevive', aliases: ['revivepet'], category: 'Pets', cooldown: 3,
    description: `Revive a dead pet ($${petsSvc.REVIVE_COST})`, usage: 'petrevive <number>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}petrevive <number from !petlist> — costs $${formatMoney(petsSvc.REVIVE_COST)}`);
      const r = ctx.svc.pets.revivePet(ctx.user, ctx.args[0]);
      await ctx.reply(`❤️‍🩹 ${r.pet.name} has been revived! Hunger ${r.pet.hunger}/100, thirst ${r.pet.thirst}/100. It needs care — !feed, !water, !play.`);
    },
  },
  {
    name: 'petdelete', aliases: ['petputdown'], category: 'Pets', cooldown: 3,
    description: 'Permanently remove a dead pet from your kennel', usage: 'petdelete <number>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}petdelete <number from !petlist>`);
      const r = ctx.svc.pets.deletePet(ctx.user, ctx.args[0]);
      await ctx.reply(`💀 ${r.name} has been removed from your kennel. You now have ${ctx.user.pets.length} pet(s).`);
    },
  },
  {
    name: 'petdex', aliases: ['dex', 'petcollection', 'petrarity'], category: 'Pets', cooldown: 5,
    description: 'Your pet species collection (discovered via adopt/rescue/breed/evolve)', usage: 'petdex',
    async execute(ctx) {
      const d = ctx.svc.pets.dexList(ctx.user);
      const img = cards.renderPetDex(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `📖 Pet Dex — ${d.discovered}/${d.total} species discovered • ${d.caught} pets caught`);
      } else {
        const lines = [`📖 Pet Dex — ${d.discovered}/${d.total} species discovered • ${d.caught} pets caught all-time`];
        for (const s of d.species) {
          lines.push(s.discovered
            ? `${s.emoji} ${s.label} (${s.tier}) — discovered!`
            : `❓ ??? (${s.tier})${s.price ? '' : ' — evolve-only'}`);
        }
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'petfusion', aliases: ['fusepet'], category: 'Pets', cooldown: 10,
    description: 'Fuse another of your pets into your active pet (+XP, permanent ATK/HP)', usage: 'petfusion <pet number>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}petfusion <number from !pets> — the fodder pet is consumed!`);
      const r = ctx.svc.pets.fusion(ctx.user, ctx.args[0]);
      await ctx.reply(`🔀 ${r.pet.name} fused with ${r.fodderName}! +${r.xpGain} XP, and permanently +1 ATK / +8 HP.`);
    },
  },
  {
    name: 'petevolve', aliases: ['evolvepet', 'evolution'], category: 'Pets', cooldown: 5,
    description: 'Evolve your active pet (check !pet for its evolution line)', usage: 'petevolve',
    async execute(ctx) {
      const r = ctx.svc.pets.evolve(ctx.user);
      const from = petsSvc.SPECIES[r.from];
      const to = petsSvc.SPECIES[r.to];
      await ctx.reply(`🧬 EVOLUTION! ${r.pet.name} evolved from ${from.emoji} ${from.label} into ${to.emoji} ${to.label} for $${formatMoney(r.cost)}!\nNew stats: HP ${petsSvc.petStats(r.pet).maxHp} • ATK ${petsSvc.petStats(r.pet).atk} • DEF ${petsSvc.petStats(r.pet).def}`);
    },
  },
  {
    name: 'petrebirth', aliases: ['rebirthpet', 'petprestige'], category: 'Pets', cooldown: 5,
    description: 'Prestige: reset a Lv.10+ pet to Lv.1 with permanent bonuses ($500)', usage: 'petrebirth',
    async execute(ctx) {
      const r = ctx.svc.pets.rebirth(ctx.user);
      await ctx.reply(`♻️ ${r.pet.name} was reborn! Back to Lv.1, but permanently +4 ATK / +15 HP (rebirths: ${r.rebirths}). Train it back up stronger!`);
    },
  },
  {
    name: 'petcostume', aliases: ['costumes'], category: 'Pets', cooldown: 3,
    description: 'Costumes for your pet: prices, owned, equipped', usage: 'petcostume',
    async execute(ctx) {
      const pet = petLine(ctx);
      const lines = ['👗 Costumes:'];
      for (const [key, def] of Object.entries(petsSvc.PET_ITEMS).filter(([, d]) => d.costume)) {
        const have = ctx.svc.items.countItem(ctx.user, key);
        const worn = pet.costume === key;
        lines.push(`${def.emoji} ${key} — $${formatMoney(def.price)}${have ? ` (owned x${have})` : ''}${worn ? ' ⭐worn' : ''}`);
      }
      lines.push(`Buy: ${ctx.prefix}petbuy <item> • Wear: ${ctx.prefix}petequip <item|none>`);
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'petequip', aliases: ['equipcostume'], category: 'Pets', cooldown: 3,
    description: 'Equip/unequip a costume on your active pet', usage: 'petequip <costume|none>',
    async execute(ctx) {
      if (!ctx.args[0]) throw new Error(`Usage: ${ctx.prefix}petequip <costume|none> — see ${ctx.prefix}petcostume`);
      const pet = ctx.svc.pets.equip(ctx.user, ctx.args[0]);
      await ctx.reply(pet.costume
        ? `👗 ${pet.name} is now wearing the ${pet.costume}! (+mood) It'll shine in !petshow.`
        : `👗 ${pet.name}'s costume removed.`);
    },
  },
  {
    name: 'pethunt', aliases: ['petforage'], category: 'Pets', cooldown: 15,
    description: 'Hunt together for loot (pet helps find bonus drops)', usage: 'pethunt',
    async execute(ctx) {
      const r = ctx.svc.pets.huntWithPet(ctx.user);
      const lines = [`🏹 You and ${r.pet.name} hunted together: found ${r.loot.name}!${r.loot.rare ? ' ✨ RARE!' : ''}`];
      if (r.bonusLoot) lines.push(`🐾 ${r.pet.name}'s nose found a bonus: ${r.bonusLoot.name}!`);
      lines.push(`+20 pet XP • sell loot with !sellall`);
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'petadventure', aliases: ['adventurepet', 'petexplore', 'explorepet'], category: 'Pets', cooldown: 30,
    description: 'Go on an adventure with your pet (random events)', usage: 'petadventure',
    async execute(ctx) {
      const r = ctx.svc.pets.adventure(ctx.user);
      const lines = [`${r.title}`, r.text];
      const gains = [];
      if (r.money) gains.push(`+$${formatMoney(r.money)}`);
      if (r.item) gains.push(`+1 ${ctx.svc.items.nameOf(r.item)}`);
      if (r.petXp) gains.push(`+${r.petXp} pet XP`);
      if (r.gems) gains.push(`+${r.gems}💎`);
      if (gains.length) lines.push(gains.join(' • '));
      await ctx.reply(lines.join('\n'));
    },
  },
  {
    name: 'petlegend', aliases: ['legendpet'], category: 'Pets', cooldown: 600,
    description: 'Challenge a legendary beast with your Lv.3+ pet (10 min cooldown)', usage: 'petlegend',
    async execute(ctx) {
      const r = ctx.svc.pets.legend(ctx.user);
      if (r.win) {
        await ctx.reply(`👑 LEGENDARY VICTORY! ${r.pet.name} defeated the ${r.legendEmoji} ${r.legendLabel} in ${r.rounds} rounds!\n+$${formatMoney(r.money)} +${r.gems}💎 +${r.xpGain} pet XP — and it's in your dex now!`);
      } else {
        await ctx.reply(`💀 The ${r.legendEmoji} ${r.legendLabel} defeated ${r.pet.name}... Train and level up, then try again in 10 minutes. (+${r.xpGain} XP for the effort)`);
      }
    },
  },
  {
    name: 'petarena', aliases: ['petpvp', 'petpvpbattle'], category: 'Pets', cooldown: 15,
    description: 'PvP battle your active pet against a tagged user\'s pet', usage: 'petarena @tag',
    async execute(ctx) {
      const target = targetUser(ctx, 'petarena');
      const r = ctx.svc.pets.arena(ctx.user, target);
      const img = await cards.renderPetArena(ctx.user, target, r);
      if (img) {
        await ctx.replyAttachment(img, r.win
          ? `🏆 Arena win! ${r.mine.name} beat ${r.theirs.name} (${target.name}) in ${r.rounds} rounds! +${r.xpGain} pet XP.`
          : `💀 Arena loss: ${r.theirs.name} (${target.name}) beat ${r.mine.name} in ${r.rounds} rounds. +${r.xpGain} pet XP for the effort.`);
      } else {
        await ctx.reply(r.win
          ? `🏆 Arena win! ${r.mine.name} beat ${r.theirs.name} (${target.name}) in ${r.rounds} rounds! +${r.xpGain} pet XP.`
          : `💀 Arena loss: ${r.theirs.name} (${target.name}) beat ${r.mine.name} in ${r.rounds} rounds. +${r.xpGain} pet XP for the effort.`);
      }
    },
  },
  {
    name: 'petduel', aliases: ['petfightpvp'], category: 'Pets', cooldown: 15,
    description: 'Duel your active pet against a replied user\'s pet (higher power wins; target must have !petsafe off)', usage: 'petduel (reply to someone)',
    async execute(ctx) {
      const id = ctx.targetID();
      if (!id) throw new Error(`Reply to someone's message to fight their pet: ${ctx.prefix}petfight`);
      const target = ctx.store.getUser(id, ctx.targetName('them'));
      const r = ctx.svc.pets.petFight(ctx.user, target);
      const won = r.win;
      await ctx.reply(
        `⚔️ PET FIGHT: ${r.mine.name} vs ${r.theirs.name} (${r.opponentOwner})\n` +
        `💪 Power: ${r.myPower} vs ${r.theirPower}\n` +
        (won
          ? `🏆 ${r.mine.name} wins! +${r.xpGain} pet XP.\n🍖 Hunger ${r.mine.hunger}/100 • 💧 Thirst ${r.mine.thirst}/100`
          : `💀 ${r.mine.name} loses to ${r.theirs.name}. +${r.xpGain} pet XP for the effort.\n🍖 Hunger ${r.mine.hunger}/100 • 💧 Thirst ${r.mine.thirst}/100`)
      );
    },
  },
  {
    name: 'petsafe', aliases: ['petsafety'], category: 'Pets', cooldown: 3,
    description: 'Toggle pet safety on/off — when on, no one can challenge your pet to a fight', usage: 'petsafe <on|off>',
    async execute(ctx) {
      const u = ctx.user;
      if (!u.settings) u.settings = {};
      const val = String(ctx.args[0] || '').toLowerCase();
      if (val === 'on' || val === '1' || val === 'true') {
        u.settings.petsafe = true;
        await ctx.reply('🛡️ Pet safety ON — no one can challenge your pet to a fight. Use !petsafe off to allow fights.');
      } else if (val === 'off' || val === '0' || val === 'false') {
        u.settings.petsafe = false;
        await ctx.reply('⚔️ Pet safety OFF — other players can challenge your pet to a fight with !petfight.');
      } else {
        const current = u.settings.petsafe ? 'ON' : 'OFF';
        await ctx.reply(`🛡️ Pet safety is currently ${current}. Usage: ${ctx.prefix}petsafe <on|off>`);
      }
    },
  },
  {
    name: 'petcompetition', aliases: ['contestpet', 'petcontest'], category: 'Pets', cooldown: 10,
    description: 'Enter your pet in today\'s talent competition (once/day)', usage: 'petcompetition',
    async execute(ctx) {
      const r = ctx.svc.pets.contest(ctx.user, 'talent');
      await ctx.reply(petContestText(ctx, r, 'talent'));
    },
  },
  {
    name: 'petshow', aliases: ['showpet'], category: 'Pets', cooldown: 10,
    description: 'Enter your pet in today\'s beauty show — costumes and mood score big (once/day)', usage: 'petshow',
    async execute(ctx) {
      const r = ctx.svc.pets.contest(ctx.user, 'show');
      await ctx.reply(petContestText(ctx, r, 'show'));
    },
  },
  {
    name: 'pethotel', aliases: ['hotelpet', 'petboarding'], category: 'Pets', cooldown: 5,
    description: `Luxury pet hotel: full restore (hunger/thirst/mood/energy, cures sick) for $${HOTEL_PRICE}`, usage: 'pethotel',
    async execute(ctx) {
      const r = ctx.svc.pets.hotel(ctx.user);
      await ctx.reply(`🏨 ${r.pet.name} checked out of the pet hotel refreshed! Full hunger/thirst/mood/energy (-$${formatMoney(r.paid)}).`);
    },
  },
];

function petContestText(ctx, r, mode) {
  const medal = { 1: '🥇 1st place!', 2: '🥈 2nd place!', 3: '🥉 3rd place!', 4: '🎖️ 4th place' }[r.placement];
  return `${mode === 'show' ? '👗 Pet Show' : '🎪 Pet Competition'} results for ${r.pet.name}: ${medal} (score ${r.score})\n+$${formatMoney(r.money)}${r.prizeItem ? ` + 1 ${ctx.svc.items.nameOf(r.prizeItem)}` : ''} • !petshow ${mode === 'talent' ? 'scores costumes + mood' : 'scores level + tricks'} — enter both daily!`;
}
