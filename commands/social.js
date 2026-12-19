'use strict';
const social = require('../src/services/social');
const { formatMoney, parseAmount } = require('../src/core/helpers');
const cards = require('../src/cards');

function needTarget(ctx, verb) {
  const targetID = ctx.targetID();
  if (!targetID) throw new Error(`Tag someone (or reply to their message) to ${verb}: ${ctx.prefix}${verb} @tag`);
  return targetID;
}

module.exports = [
  {
    name: 'gift', aliases: ['give'], category: 'Social', cooldown: 3,
    description: 'Gift cash to a tagged/replied user', usage: 'gift @tag <amount>',
    async execute(ctx) {
      const targetID = needTarget(ctx, 'gift');
      const amt = ctx.args.map(parseAmount).find((v) => v != null);
      if (amt == null) throw new Error(`Usage: ${ctx.prefix}gift @tag <amount>`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.svc.social.gift(ctx.user, target, amt);
      const img = await cards.renderGift(ctx.user, target, amt);
      if (img) {
        await ctx.replyAttachment(img, `🎁 You gifted $${formatMoney(amt)} to ${target.name}!`);
      } else {
        await ctx.reply(`🎁 You gifted $${formatMoney(amt)} to ${target.name}!`);
      }
    },
  },
  ...Object.keys(social.INTERACTIONS).map((kind) => ({
    name: kind, category: 'Social', cooldown: 3,
    description: `${kind[0].toUpperCase()}${kind.slice(1)} someone`, usage: `${kind} @tag`,
    async execute(ctx) {
      needTarget(ctx, kind);
      await ctx.reply(ctx.svc.social.interact(kind, ctx.user.name, ctx.targetName('them')));
    },
  })),
  {
    name: 'marry', aliases: [], category: 'Social', cooldown: 5,
    description: 'Marry a tagged/replied user', usage: 'marry @tag',
    async execute(ctx) {
      const targetID = needTarget(ctx, 'marry');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const p = ctx.svc.social.marry(ctx.user, target);
      const pics = { [ctx.user.id]: await cards.fetchProfilePic(ctx.user.id), [p.id]: await cards.fetchProfilePic(p.id) };
      const img = await cards.renderMarry(ctx.user, { id: p.id, name: p.name });
      if (img) {
        await ctx.replyAttachment(img, `💍 ${ctx.user.name} and ${p.name} are now married! Congratulations! 🎉`);
      } else {
        await ctx.reply(`💍 ${ctx.user.name} and ${p.name} are now married! Congratulations! 🎉`);
      }
    },
  },
  {
    name: 'propose', aliases: ['proposal'], category: 'Social', cooldown: 10,
    description: 'Propose marriage to a tagged/replied user', usage: 'propose @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to propose to: ${ctx.prefix}propose @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const result = ctx.svc.social.propose(ctx.user, target);
      const img = await cards.renderPropose(ctx.user, target);
      if (img) {
        await ctx.replyAttachment(img, `💍 ${ctx.user.name} proposed to ${target.name}! They can \`!acceptpropose\` or \`!declinepropose\`.`);
      } else {
        await ctx.reply(`💍 ${ctx.user.name} proposed to ${target.name}! They can \`!acceptpropose\` or \`!declinepropose\`.`);
      }
    },
  },
  {
    name: 'acceptpropose', aliases: ['acceptprop'], category: 'Social', cooldown: 3,
    description: 'Accept a pending marriage proposal', usage: 'acceptpropose',
    async execute(ctx) {
      const u = ctx.user;
      if (!u.pendingProposal) throw new Error(`You have no pending proposal to accept.`);
      const proposer = ctx.store.getUser(u.pendingProposal.from, u.pendingProposal.fromName);
      const r = ctx.svc.social.acceptPropose(u, proposer);
      const img = await cards.renderMarry(u, { id: r.partner.id, name: r.partner.name });
      if (img) {
        await ctx.replyAttachment(img, `💍 ${u.name} accepted ${r.partner.name}'s proposal! You are now married! 🎉`);
      } else {
        await ctx.reply(`💍 ${u.name} accepted ${r.partner.name}'s proposal! You are now married! 🎉`);
      }
    },
  },
  {
    name: 'declinepropose', aliases: ['decline'], category: 'Social', cooldown: 3,
    description: 'Decline a pending marriage proposal', usage: 'declinepropose',
    async execute(ctx) {
      const u = ctx.user;
      if (!u.pendingProposal) throw new Error(`You have no pending proposal to decline.`);
      const fromName = ctx.svc.social.declinePropose(u, u.pendingProposal.from);
      await ctx.reply(`💔 ${u.name} declined ${fromName}'s proposal.`);
    },
  },
  {
    name: 'divorce', category: 'Social', cooldown: 5,
    description: 'Divorce your partner', usage: 'divorce',
    async execute(ctx) {
      const ex = ctx.svc.social.divorce(ctx.user);
      const img = await cards.renderDivorce(ctx.user, { id: ex.id, name: ex.name }, 'divorce');
      if (img) {
        await ctx.replyAttachment(img, `💔 ${ctx.user.name} divorced ${ex.name}.`);
      } else {
        await ctx.reply(`💔 ${ctx.user.name} divorced ${ex.name}.`);
      }
    },
  },
  {
    name: 'bestie', aliases: ['bff'], category: 'Social', cooldown: 5,
    description: 'Set your bestie', usage: 'bestie @tag',
    async execute(ctx) {
      const targetID = needTarget(ctx, 'bestie');
      const b = ctx.svc.social.setBestie(ctx.user, { id: targetID, name: ctx.targetName('them') });
      const img = await cards.renderBestie(ctx.user, { id: b.id, name: b.name });
      if (img) {
        await ctx.replyAttachment(img, `👯 ${b.name} is now ${ctx.user.name}'s bestie!`);
      } else {
        await ctx.reply(`👯 ${b.name} is now ${ctx.user.name}'s bestie!`);
      }
    },
  },
  {
    name: 'couple', aliases: ['partner', 'relationship'], category: 'Social', cooldown: 3,
    description: 'Show your partner/bestie', usage: 'couple',
    async execute(ctx) {
      const u = ctx.user;
      const img = await cards.renderCouple(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `👯 Social circle for ${u.name}:`);
      } else {
        const lines = [
          u.partner ? `💍 Partner: ${u.partner.name} (since ${new Date(u.partner.since).toLocaleDateString('en-US')})` : '💔 Single — !marry @tag to change that.',
          u.bestie ? `👯 Bestie: ${u.bestie.name}` : '👯 No bestie yet — !bestie @tag.',
        ];
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'ship', aliases: ['shiprank', 'compatibility'], category: 'Social', cooldown: 3,
    description: 'Check compatibility with someone', usage: 'ship @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to check compatibility: ${ctx.prefix}ship @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const c = ctx.svc.social.compatibility(ctx.user, target);
      const img = await cards.renderShip(ctx.user, target, c);
      if (img) {
        await ctx.replyAttachment(img, `💘 ${ctx.user.name} ❤️ ${target.name} — ${c.score}% — ${c.label}`);
      } else {
        const bar = '█'.repeat(Math.round(c.score / 10)) + '░'.repeat(10 - Math.round(c.score / 10));
        await ctx.reply(`💘 ${ctx.user.name} ❤️ ${target.name}\n${bar} ${c.score}% — ${c.label}`);
      }
    },
  },
  {
    name: 'crush', aliases: ['secretcrush'], category: 'Social', cooldown: 3,
    description: 'Set a secret crush on someone', usage: 'crush @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag your crush: ${ctx.prefix}crush @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.svc.social.setCrush(ctx.user, target);
      const img = await cards.renderCrush(ctx.user, target);
      if (img) {
        await ctx.replyAttachment(img, `💘 You now have a crush on ${target.name}. (It's a secret — only you can see it.)`);
      } else {
        await ctx.reply(`💘 You now have a crush on ${target.name}. (It's a secret — only you can see it.)`);
      }
    },
  },
  {
    name: 'unfriend', aliases: ['removebestie'], category: 'Social', cooldown: 3,
    description: 'Remove your bestie', usage: 'unfriend',
    async execute(ctx) {
      const ex = ctx.svc.social.removeBestie(ctx.user);
      const img = await cards.renderUnfriend(ctx.user, { id: ex.id, name: ex.name });
      if (img) {
        await ctx.replyAttachment(img, `💔 You and ${ex.name} are no longer besties.`);
      } else {
        await ctx.reply(`💔 You and ${ex.name} are no longer besties.`);
      }
    },
  },
  {
    name: 'friends', aliases: ['social'], category: 'Social', cooldown: 3,
    description: 'Show your partner, bestie and crush', usage: 'friends',
    async execute(ctx) {
      const u = ctx.user;
      const img = await cards.renderFriends(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `👯 Your social circle for ${u.name}:`);
      } else {
        const lines = ['👯 Your social circle:'];
        lines.push(u.partner ? `💍 Partner: ${u.partner.name}` : '💔 No partner — !marry @tag');
        lines.push(u.bestie ? `👯 Bestie: ${u.bestie.name}` : '👯 No bestie — !bestie @tag');
        lines.push(u.crush ? `💘 Crush: ${u.crush.name}` : '💘 No crush — !crush @tag');
        lines.push(u.nickname ? `🏷️ Nickname: ${u.nickname}` : '🏷️ No nickname — !nickname <name>');
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'confess', aliases: ['confessionbox'], category: 'Social', cooldown: 5,
    description: 'Send an anonymous confession', usage: 'confess <message>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}confess <your message>`);
      await ctx.reply(`📬 Anonymous confession: "${ctx.rawArgs}"`);
    },
  },
  {
    name: 'truth', aliases: ['truthordare'], category: 'Social', cooldown: 3,
    description: 'Get a random truth question', usage: 'truth',
    async execute(ctx) {
      const truths = [
        'What is your biggest fear?',
        'Have you ever lied to get out of trouble?',
        'What is your most embarrassing moment?',
        'Who was your first crush?',
        'What is a secret you have never told anyone?',
      ];
      await ctx.reply(`🤐 Truth: ${truths[Math.floor(Math.random() * truths.length)]}`);
    },
  },
  {
    name: 'dare', category: 'Social', cooldown: 3,
    description: 'Get a random dare challenge', usage: 'dare',
    async execute(ctx) {
      const dares = [
        'Send a voice message singing the chorus of your favorite song.',
        'Change your profile picture to something silly for 1 hour.',
        'Tell someone in this chat why you appreciate them.',
        'Do your best impression of a famous person.',
        'Send a meme that describes your current mood.',
      ];
      await ctx.reply(`😈 Dare: ${dares[Math.floor(Math.random() * dares.length)]}`);
    },
  },
  {
    name: 'rate', aliases: ['rating'], category: 'Social', cooldown: 3,
    description: 'Rate someone 1-10', usage: 'rate @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to rate: ${ctx.prefix}rate @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const score = Math.floor(Math.random() * 11);
      const img = await cards.renderRate(ctx.user, target, score);
      if (img) {
        await ctx.replyAttachment(img, `⭐ ${ctx.user.name} rates ${target.name}: ${score}/10 ${'★'.repeat(score)}☆`);
      } else {
        const stars = '★'.repeat(score) + '☆'.repeat(10 - score);
        await ctx.reply(`⭐ ${ctx.user.name} rates ${target.name}: ${score}/10 ${stars}`);
      }
    },
  },
  {
    name: 'pair', aliases: ['match', 'lovepair'], category: 'Social', cooldown: 10,
    description: 'Pair with someone and check your love meter', usage: 'pair @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to pair with: ${ctx.prefix}pair @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const result = ctx.svc.social.pair(ctx.user, target);
      const pics = { [ctx.user.id]: await cards.fetchProfilePic(ctx.user.id), [target.id]: await cards.fetchProfilePic(target.id) };
      const img = await cards.renderPair(ctx.user, target, result);
      const heart = result.score >= 75 ? '💞' : result.score >= 60 ? '✨' : result.score >= 40 ? '🙂' : '⚡';
      if (img) {
        await ctx.replyAttachment(img, `${heart} ${ctx.user.name} ❤️ ${target.name} — ${result.label} (${result.score}%)`);
      } else {
        await ctx.reply(`${heart} ${ctx.user.name} ❤️ ${target.name} — ${result.label} (${result.score}%)`);
      }
    },
  },
  {
    name: 'unpair', aliases: ['unmatch'], category: 'Social', cooldown: 3,
    description: 'End your current pair bond', usage: 'unpair',
    async execute(ctx) {
      const ex = ctx.svc.social.unpair(ctx.user);
      await ctx.reply(`💔 You and ${ex.name} are no longer paired.`);
    },
  },
  {
    name: 'bestfriend', aliases: ['bestfriends', 'bf'], category: 'Social', cooldown: 3,
    description: 'Set your bestie', usage: 'bestfriend @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag your bestie: ${ctx.prefix}bestfriend @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const b = ctx.svc.social.setBestie(ctx.user, target);
      await ctx.reply(`👯 ${b.name} is now ${ctx.user.name}'s bestie!`);
    },
  },
  {
    name: 'relationshipstatus', aliases: ['status'], category: 'Social', cooldown: 3,
    description: 'Show your relationship status', usage: 'relationshipstatus',
    async execute(ctx) {
      const u = ctx.user;
      const img = await cards.renderRelationshipStatus(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `💍 Relationship status for ${u.name}:`);
      } else {
        if (u.partner) {
          const since = new Date(u.partner.since).toLocaleDateString('en-US');
          await ctx.reply(`💍 In a relationship with ${u.partner.name} since ${since}.`);
        } else {
          await ctx.reply('💔 Single — !marry @tag to change that.');
        }
      }
    },
  },
  {
    name: 'wedding', aliases: ['wed'], category: 'Social', cooldown: 5,
    description: 'Marry a tagged/replied user', usage: 'wedding @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag who you want to marry: ${ctx.prefix}wedding @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const p = ctx.svc.social.marry(ctx.user, target);
      const img = await cards.renderMarry(ctx.user, { id: p.id, name: p.name });
      if (img) {
        await ctx.replyAttachment(img, `💍 ${ctx.user.name} and ${p.name} are now married! Congratulations! 🎉`);
      } else {
        await ctx.reply(`💍 ${ctx.user.name} and ${p.name} are now married! Congratulations! 🎉`);
      }
    },
  },
  {
    name: 'breakup', aliases: ['split'], category: 'Social', cooldown: 5,
    description: 'Divorce your partner', usage: 'breakup',
    async execute(ctx) {
      const ex = ctx.svc.social.divorce(ctx.user);
      const img = await cards.renderDivorce(ctx.user, { id: ex.id, name: ex.name }, 'breakup');
      if (img) {
        await ctx.replyAttachment(img, `💔 ${ctx.user.name} and ${ex.name} are no longer together.`);
      } else {
        await ctx.reply(`💔 ${ctx.user.name} and ${ex.name} are no longer together.`);
      }
    },
  },
  {
    name: 'anniversary', aliases: ['anniv'], category: 'Social', cooldown: 3,
    description: 'Show how long you have been with your partner', usage: 'anniversary',
    async execute(ctx) {
      const u = ctx.user;
      if (!u.partner) { await ctx.reply('💔 You have no partner — !marry @tag.'); return; }
      const since = new Date(u.partner.since);
      const days = Math.floor((Date.now() - since) / 86400000);
      const img = await cards.renderAnniversary(ctx.user, u.partner, days);
      if (img) {
        await ctx.replyAttachment(img, `💍 You and ${u.partner.name} have been together for ${days} day${days === 1 ? '' : 's'} (since ${since.toLocaleDateString('en-US')}).`);
      } else {
        await ctx.reply(`💍 You and ${u.partner.name} have been together for ${days} day${days === 1 ? '' : 's'} (since ${since.toLocaleDateString('en-US')}).`);
      }
    },
  },
  {
    name: 'forgive', aliases: ['pardon'], category: 'Social', cooldown: 5,
    description: 'Forgive (unban) someone in this chat', usage: 'forgive @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}forgive @tag`);
      if (ctx.group.banned) delete ctx.group.banned[String(targetID)];
      await ctx.reply('✅ Forgiven — they can use commands again in this chat.');
    },
  },
  {
    name: 'loveletter', aliases: ['ll'], category: 'Social', cooldown: 5,
    description: 'Send a love letter to someone', usage: 'loveletter @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag who to send a love letter to: ${ctx.prefix}loveletter @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const img = await cards.renderLoveLetter(ctx.user, target);
      if (img) {
        await ctx.replyAttachment(img, `💌 A love letter from ${ctx.user.name} to ${target.name}:\n\nMy dearest,\nEvery moment with you feels like a jackpot. 💰\nYou are my daily reward, my weekly bonus, and my monthly surprise all in one. 🎁\n\nForever yours,\n${ctx.user.name}`);
      } else {
        const lines = [
          `💌 A love letter from ${ctx.user.name} to ${target.name}:`,
          '',
          'My dearest,',
          'Every moment with you feels like a jackpot. 💰',
          'You are my daily reward, my weekly bonus, and my monthly surprise all in one. 🎁',
          '',
          'Forever yours,',
          ctx.user.name,
        ];
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'friendshiptest', aliases: ['friendtest'], category: 'Social', cooldown: 3,
    description: 'Test your friendship with someone', usage: 'friendshiptest @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to test friendship: ${ctx.prefix}friendshiptest @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const u = ctx.user;
      let score = 0;
      if (u.bestie && u.bestie.id === targetID) score += 40;
      if (u.crush && u.crush.id === targetID) score += 20;
      if (u.partner && u.partner.id === targetID) score += 30;
      score += Math.floor(Math.random() * 11);
      score = Math.min(100, score);
      const comment = score >= 80 ? 'Best friends forever!' : score >= 50 ? 'Solid friends.' : 'Acquaintances.';
      const img = await cards.renderFriendshipTest(ctx.user, target, score, comment);
      if (img) {
        await ctx.replyAttachment(img, `👯 Friendship test: ${ctx.user.name} ↔ ${target.name}\n${score}/100 — ${comment}`);
      } else {
        await ctx.reply(`👯 Friendship test: ${ctx.user.name} ↔ ${target.name}\n${score}/100 — ${comment}`);
      }
    },
  },
  {
    name: 'nickname', aliases: ['nick', 'setnick'], category: 'Social', cooldown: 3,
    description: 'Set your nickname', usage: 'nickname <name>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}nickname <your nickname>`);
      const name = String(ctx.rawArgs).trim().slice(0, 30);
      ctx.user.nickname = name;
      const img = await cards.renderNickname(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🏷️ Your nickname is now "${name}".`);
      } else {
        await ctx.reply(`🏷️ Your nickname is now "${name}".`);
      }
    },
  },
  {
    name: 'socialrank', aliases: ['socialleaderboard'], category: 'Social', cooldown: 5,
    description: 'Social leaderboard — most married, most crimes, etc.', usage: 'socialrank',
    async execute(ctx) {
      const users = ctx.store.allUsers();
      const married = users.filter((u) => u.partner).length;
      const besties = users.filter((u) => u.bestie).length;
      const crushes = users.filter((u) => u.crush).length;
      const ranked = users
        .map((u) => {
          let label = 'Single player';
          let count = 0;
          if (u.partner) { label = '💍 Married'; count = 1; }
          else if (u.bestie) { label = '👯 Has bestie'; count = 1; }
          else if (u.crush) { label = '💘 Has crush'; count = 1; }
          return { id: u.id, name: u.name, label, count };
        })
        .sort((a, b) => b.count - a.count).slice(0, 10);
      const pics = {};
      for (const r of ranked) {
        pics[r.id] = await cards.fetchProfilePic(r.id);
      }
      const img = await cards.renderSocialRank(ranked, pics);
      if (img) {
        await ctx.replyAttachment(img, `🏆 Social Leaderboard — ${married} married couples, ${besties} besties, ${crushes} active crushes`);
      } else {
        await ctx.reply(
          `🏆 Social Leaderboard:\n` +
          `💍 Married: ${married} couples\n` +
          `👯 Besties: ${besties} set\n` +
          `💘 Crushes: ${crushes} active\n` +
          `👥 Total players: ${users.length}`
        );
      }
    },
  },
];
