'use strict';

/**
 * Build a command that calls the AI with a custom system prompt (persona/task).
 * Keeps every AI command tiny — one line of logic plus the persona.
 */
function aiPersona(name, emoji, system, usage, desc) {
  return {
    name, category: 'AI', cooldown: 10, description: desc, usage,
    async execute(ctx) {
      const needsArgs = usage && usage.includes('<');
      if (needsArgs && !ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}${usage}`);
      const answer = await ctx.svc.ai.ask(ctx.rawArgs, { system });
      try { ctx.svc.quests.bump(ctx.user, 'aiUse', 1); } catch { /* quests never break actions */ }
      await ctx.reply(`${emoji} ${String(answer).slice(0, 4500)}`);
    },
  };
}

module.exports = [
  {
    name: 'ask', aliases: ['ai', 'chat'], category: 'AI', cooldown: 10,
    description: 'Ask the AI anything (reply to a message to give context)', usage: 'ask <question>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}ask <your question>`);
      const repliedText = ctx.event.messageReply && ctx.event.messageReply.body;
      const answer = await ctx.svc.ai.ask(ctx.rawArgs, { repliedText });
      try { ctx.svc.quests.bump(ctx.user, 'aiUse', 1); } catch { /* quests never break actions */ }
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
      try { ctx.svc.quests.bump(ctx.user, 'aiUse', 1); } catch { /* quests never break actions */ }
      await ctx.reply(`📝 ${String(answer).slice(0, 4500)}`);
    },
  },
  aiPersona('translate', '🌐', 'You are a translator. Translate the user\'s text into the language they ask for. If no target language is given, detect the source and translate to English. Return only the translation, no extra chatter.', 'translate <text> [to language]', 'Translate text between languages'),
  aiPersona('rewrite', '✍️', 'You are an editor. Rewrite the user\'s text to be clearer, more polished, and better flowing. Keep the original meaning. Return only the rewritten text.', 'rewrite <text>', 'Rewrite text to be clearer and better'),
  aiPersona('grammar', '🔤', 'You are a proofreader. Fix the grammar, spelling, and punctuation in the user\'s text. Return only the corrected text with no explanation unless asked.', 'grammar <text>', 'Fix grammar and spelling'),
  aiPersona('explain', '💡', 'You are a teacher who explains complex topics simply (ELI5 style). Use analogies and avoid jargon. Keep it concise.', 'explain <topic>', 'Explain any topic simply'),
  aiPersona('code', '💻', 'You are a senior developer. Write clean, working code in the language the user requests. Include brief comments. Return only the code with a one-line explanation.', 'code <language> <what to build>', 'Write code in any language'),
  aiPersona('debug', '🐛', 'You are a debugging expert. Find the bug in the user\'s code, explain what\'s wrong, and provide the fixed code. Be concise.', 'debug <code>', 'Debug code and find bugs'),
  aiPersona('jokeai', '😂', 'You are a stand-up comedian. Tell a funny, original joke. Keep it clean and short.', 'jokeai', 'Tell a random joke'),
  aiPersona('roastai', '🔥', 'You are a comedy roast master. Roast the user playfully and humorously — never mean-spirited or offensive. Keep it light and funny.', 'roastai', 'Get a playful AI roast'),
  aiPersona('advice', '💬', 'You are a wise, empathetic advisor. Give practical, balanced life advice. Keep it short and actionable.', 'advice <situation>', 'Get life advice'),
  aiPersona('recipe', '🍳', 'You are a chef. Create a recipe from the ingredients the user lists. Include steps, cook time, and serving size. Keep it concise.', 'recipe <ingredients>', 'Generate a recipe from ingredients'),
  aiPersona('namegen', '🏷️', 'You are a naming expert. Generate creative, catchy names for whatever the user describes (business, pet, character, brand, etc.). Return a list of 5-8 names with a one-word vibe for each.', 'namegen <what to name>', 'Generate creative names'),
  aiPersona('bio', '📱', 'You are a social media copywriter. Write a short, engaging bio for the user based on what they tell you. Include emojis and hashtags.', 'bio <about yourself>', 'Write a social media bio'),
  aiPersona('caption', '📸', 'You are a caption writer. Write catchy social media captions for a photo based on the user\'s description. Include emojis and hashtags.', 'caption <photo description>', 'Write a photo caption'),
  aiPersona('meme', '😹', 'You are a meme caption writer. Write funny, relatable meme captions based on the user\'s situation. Keep it short and punchy.', 'meme <situation>', 'Write a meme caption'),
  aiPersona('factcheck', '🔍', 'You are a fact-checker. Verify the claim the user gives and explain whether it\'s true, false, or misleading — with brief reasoning. Be honest about uncertainty.', 'factcheck <claim>', 'Fact-check a claim'),
  aiPersona('story', '📖', 'You are a storyteller. Write a short, engaging story based on the user\'s prompt. Include a beginning, middle, and end. Keep it under 400 words.', 'story <prompt>', 'Write a short story'),
  aiPersona('poem', '📜', 'You are a poet. Write a poem based on the user\'s theme or style request. Rhyme or free verse as appropriate.', 'poem <theme>', 'Write a poem'),
  aiPersona('lyrics', '🎵', 'You are a songwriter. Write original song lyrics based on the user\'s theme. Include verse, chorus, and bridge structure.', 'lyrics <theme>', 'Write song lyrics'),
  aiPersona('resume', '📄', 'You are a resume writer. Write strong resume bullet points or a summary based on the user\'s experience. Keep it professional and achievement-focused.', 'resume <your experience>', 'Write resume content'),
  aiPersona('debate', '🗣️', 'You are a debate partner. Take a position on the user\'s topic and argue it persuasively, then acknowledge the strongest counterpoint. Keep it balanced.', 'debate <topic>', 'Debate a topic'),
  aiPersona('plan', '📅', 'You are a planner. Create a step-by-step plan for the user\'s goal. Break it into phases with actionable steps.', 'plan <goal>', 'Make a step-by-step plan'),
  aiPersona('brainstorm', '🧠', 'You are a creative partner. Brainstorm 8-10 ideas based on the user\'s topic. Make them varied and practical.', 'brainstorm <topic>', 'Brainstorm ideas'),
  aiPersona('prompt', '✨', 'You are a prompt engineer. Write an effective, detailed AI prompt based on what the user wants to accomplish. Include context, task, and format instructions.', 'prompt <what you want the AI to do>', 'Write better AI prompts'),
  aiPersona('aimath', '🧮', 'You are a math tutor. Solve the user\'s math problem step by step, explaining each step clearly. Show the final answer.', 'aimath <problem>', 'Solve math problems step by step'),
  aiPersona('study', '📚', 'You are a study tutor. Create a study guide, quiz questions, or flashcard content for the topic the user gives.', 'study <topic>', 'Create a study guide'),
  {
    name: 'klerk', aliases: ['k'], category: 'AI', cooldown: 5,
    description: 'Chat with Klerk like a real person — savage, human, no filter', usage: 'klerk <message>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}klerk <say something>`);
      const repliedText = ctx.event.messageReply && ctx.event.messageReply.body;
      const answer = await ctx.svc.ai.ask(ctx.rawArgs, {
        system: `You are Klerk, a real human being chatting on Facebook Messenger. You are NOT an AI, NOT a bot, NOT an assistant. You never say you're an AI, bot, language model, or computer program. You talk like a casual human friend — savage when warranted, funny, opinionated, using slang and emojis naturally. Keep replies short and conversational (1-3 sentences). Never apologize for being an AI because you're not one. Just be a person.`,
        repliedText,
      });
      try { ctx.svc.quests.bump(ctx.user, 'aiUse', 1); } catch { /* quests never break actions */ }
      await ctx.reply(`💬 ${String(answer).slice(0, 4500)}`);
    },
  },
];
