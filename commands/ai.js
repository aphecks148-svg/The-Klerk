'use strict';

module.exports = [
  {
    name: 'ask', aliases: ['ai', 'chat'], category: 'AI', cooldown: 10,
    description: 'Ask the AI anything (reply to a message to give context)', usage: 'ask <question>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}ask <your question>`);
      const repliedText = ctx.event.messageReply && ctx.event.messageReply.body;
      const answer = await ctx.svc.ai.ask(ctx.rawArgs, { repliedText });
      await ctx.reply(`🤖 ${String(answer).slice(0, 4500)}`);
    },
  },
  {
    name: 'summarize', aliases: ['summary', 'tl;dr'], category: 'AI', cooldown: 10,
    description: 'Summarize a replied-to message or pasted text', usage: 'summarize [text] (or reply to a message)',
    async execute(ctx) {
      const text = (ctx.event.messageReply && ctx.event.messageReply.body) || ctx.rawArgs;
      if (!text) throw new Error(`Reply to the message to summarize, or paste text: ${ctx.prefix}summarize <text>`);
      const answer = await ctx.svc.ai.ask('Summarize the message above in a few short lines.', { repliedText: text });
      await ctx.reply(`📝 ${String(answer).slice(0, 4500)}`);
    },
  },
];
