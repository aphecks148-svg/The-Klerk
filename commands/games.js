'use strict';
const { formatMoney, parseAmount } = require('../src/core/helpers');
const cards = require('../src/cards');

function betFrom(ctx, usage) {
  const bet = parseAmount(ctx.args[0]);
  if (bet == null) throw new Error(`Usage: ${ctx.prefix}${usage}`);
  return bet;
}

module.exports = [
  {
    name: 'slots', aliases: ['slot', 'spin'], category: 'Games', cooldown: 3,
    description: 'Slot machine — pairs pay 2x, triples up to 25x', usage: 'slots <bet>',
    async execute(ctx) {
      const r = ctx.svc.games.slots(ctx.user, betFrom(ctx, 'slots <bet>'));
      const img = await cards.renderSlots(ctx.user, r);
      const verdict = r.kind === 'jackpot' ? '🎉 JACKPOT!' : r.kind === 'pair' ? '✨ Pair!' : 'No luck — spin again!';
      if (img) {
        await ctx.replyAttachment(img, `${verdict} ${r.payout ? `+$${formatMoney(r.payout)}` : `-$${formatMoney(r.bet)}`} • 💵 $${formatMoney(r.money)}`);
      } else {
        await ctx.reply(`🎰 ${r.reels.join(' ')}\n${verdict} ${r.payout ? `+$${formatMoney(r.payout)}` : `-$${formatMoney(r.bet)}`} • 💵 $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'dice', aliases: ['rolldice'], category: 'Games', cooldown: 3,
    description: 'Guess the d6 roll — correct pays 5x', usage: 'dice <bet> <1-6>',
    async execute(ctx) {
      const r = ctx.svc.games.dice(ctx.user, betFrom(ctx, 'dice <bet> <1-6>'), ctx.args[1]);
      const img = await cards.renderDice(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `🎲 You guessed ${r.guess}, rolled ${r.roll}.${r.win ? ` You win $${formatMoney(r.payout)}! 🎉` : ` You lose $${formatMoney(r.bet)}.`}\n💵 $${formatMoney(r.money)}`);
      } else {
        await ctx.reply(`🎲 You guessed ${r.guess}, rolled ${r.roll}.${r.win ? ` You win $${formatMoney(r.payout)}! 🎉` : ` You lose $${formatMoney(r.bet)}.`}\n💵 $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'coinflip', aliases: ['cf', 'coin'], category: 'Games', cooldown: 3,
    description: 'Heads or tails — correct pays 2x', usage: 'coinflip <bet> <heads|tails>',
    async execute(ctx) {
      const r = ctx.svc.games.coinflip(ctx.user, betFrom(ctx, 'coinflip <bet> <heads|tails>'), ctx.args[1]);
      const img = await cards.renderCoinflip(ctx.user, r);
      if (img) {
        await ctx.replyAttachment(img, `🪙 It landed on ${r.result}. ${r.win ? `You win $${formatMoney(r.payout)}! 🎉` : `You lose $${formatMoney(r.bet)}.`}\n💵 $${formatMoney(r.money)}`);
      } else {
        await ctx.reply(`🪙 It landed on ${r.result}. ${r.win ? `You win $${formatMoney(r.payout)}! 🎉` : `You lose $${formatMoney(r.bet)}.`}\n💵 $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: 'rps', aliases: ['rockpaperscissors'], category: 'Games', cooldown: 3,
    description: 'Rock/paper/scissors — win pays 2x, draw refunds', usage: 'rps <bet> <rock|paper|scissors>',
    async execute(ctx) {
      const emoji = { rock: '🪨', paper: '📄', scissors: '✂️' };
      const r = ctx.svc.games.rps(ctx.user, betFrom(ctx, 'rps <bet> <rock|paper|scissors>'), ctx.args[1]);
      const img = await cards.renderRPS(ctx.user, r);
      const verdict = r.result === 'win' ? `You win $${formatMoney(r.payout)}! 🎉` : r.result === 'draw' ? 'Draw — bet refunded.' : `You lose $${formatMoney(r.bet)}.`;
      if (img) {
        await ctx.replyAttachment(img, `${emoji[r.you]} vs ${emoji[r.computer]} — ${verdict}\n💵 $${formatMoney(r.money)}`);
      } else {
        await ctx.reply(`${emoji[r.you]} vs ${emoji[r.computer]} — ${verdict}\n💵 $${formatMoney(r.money)}`);
      }
    },
  },
  {
    name: '8ball', aliases: ['eightball', 'ask8'], category: 'Games', cooldown: 3,
    description: 'Ask the magic 8-ball a yes/no question', usage: '8ball <question>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}8ball <your question>`);
      const answers = [
        'It is certain 🔮', 'Without a doubt ✅', 'Yes definitely ✅', 'You may rely on it 👍',
        'As I see it, yes 👀', 'Most likely 🤞', 'Outlook good 🌤️', 'Yes ✅',
        'Signs point to yes 📈', 'Reply hazy, try again 🌫️', 'Ask again later ⏳',
        'Better not tell you now 🤐', 'Cannot predict now 🌀', 'Concentrate and ask again 🧠',
        'Don\'t count on it ❌', 'My reply is no 🚫', 'My sources say no 📉',
        'Outlook not so good 🌧️', 'Very doubtful 😬',
      ];
      await ctx.reply(`🎱 ${answers[Math.floor(Math.random() * answers.length)]}`);
    },
  },
  {
    name: 'riddle', aliases: ['riddles'], category: 'Games', cooldown: 5,
    description: 'Solve a riddle', usage: 'riddle',
    async execute(ctx) {
      const riddles = [
        { q: 'I have keys but no locks, space but no room. You can enter but never leave. What am I?', a: 'keyboard' },
        { q: 'The more you take, the more you leave behind. What am I?', a: 'footsteps' },
        { q: 'I am always hungry, I must always be fed. But if you give me water, I soon die. What am I?', a: 'fire' },
        { q: 'I have cities but no houses, mountains but no trees, water but no fish. What am I?', a: 'map' },
        { q: 'What has to be broken before you can use it?', a: 'egg' },
        { q: 'What gets wetter as it dries?', a: 'towel' },
        { q: 'What begins with T, ends with T, and has T in it?', a: 'teapot' },
      ];
      const r = riddles[Math.floor(Math.random() * riddles.length)];
      ctx._riddleAnswer = r.a; // store for !guess style check — not persisted, just this session
      await ctx.reply(`❓ Riddle: ${r.q}\nReply with your answer!`);
    },
  },
  {
    name: 'trivia', aliases: ['quiz'], category: 'Games', cooldown: 5,
    description: 'Answer a trivia question', usage: 'trivia',
    async execute(ctx) {
      const trivia = [
        { q: 'What is the capital of Japan?', a: 'tokyo' },
        { q: 'Which planet is known as the Red Planet?', a: 'mars' },
        { q: 'What is the largest ocean on Earth?', a: 'pacific' },
        { q: 'Who wrote Romeo and Juliet?', a: 'shakespeare' },
        { q: 'What is the chemical symbol for gold?', a: 'au' },
        { q: 'How many continents are there?', a: '7' },
        { q: 'What is the smallest country in the world?', a: 'vatican city' },
        { q: 'Which gas do plants absorb from the atmosphere?', a: 'carbon dioxide' },
      ];
      const t = trivia[Math.floor(Math.random() * trivia.length)];
      ctx._triviaAnswer = t.a;
      await ctx.reply(`🧠 Trivia: ${t.q}\nReply with your answer!`);
    },
  },
  {
    name: 'guess', aliases: ['guessnumber'], category: 'Games', cooldown: 3,
    description: 'Guess my number (1-100)', usage: 'guess <number>',
    async execute(ctx) {
      const n = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Guess');
      if (n > 100) throw new Error('Guess a number between 1 and 100.');
      const secret = Math.floor(Math.random() * 100) + 1;
      const diff = Math.abs(n - secret);
      let verdict;
      if (n === secret) verdict = `🎯 Exact match! The number was ${secret}.`;
      else if (diff <= 5) verdict = `🔥 So close! The number was ${secret}.`;
      else if (diff <= 15) verdict = `🌡️ Getting warmer. The number was ${secret}.`;
      else if (n < secret) verdict = `❄️ Too low. The number was ${secret}.`;
      else verdict = `❄️ Too high. The number was ${secret}.`;
      await ctx.reply(`🎲 You guessed ${n}. ${verdict}`);
    },
  },
  {
    name: 'wouldyourather', aliases: ['wouldyou', 'wyr'], category: 'Games', cooldown: 3,
    description: 'Would you rather — pick one', usage: 'wouldyourather',
    async execute(ctx) {
      const qs = [
        'Would you rather have $1,000 every day for the rest of your life, or $1,000,000 right now?',
        'Would you rather be able to fly or be invisible?',
        'Would you rather have unlimited pizza for a year, or unlimited sushi for a year?',
        'Would you rather live in the mountains or at the beach?',
        'Would you rather never use social media again, or never watch movies again?',
        'Would you rather be the funniest person in the room, or the smartest?',
        'Would you rather travel to the past or the future?',
      ];
      await ctx.reply(`🤔 ${qs[Math.floor(Math.random() * qs.length)]}`);
    },
  },
  {
    name: 'neverhaveiever', aliases: ['never'], category: 'Games', cooldown: 3,
    description: 'Never have I ever — a prompt for you and your friends', usage: 'neverhaveiever',
    async execute(ctx) {
      const qs = [
        'Never have I ever lied to get out of trouble.',
        'Never have I ever skipped work or school just to play games.',
        'Never have I ever sent a text to the wrong person.',
        'Never have I ever eaten food that fell on the floor.',
        'Never have I ever pretended to be asleep to avoid someone.',
        'Never have I ever cried during a movie.',
        'Never have I ever stolen something (even something small).',
      ];
      await ctx.reply(`🙈 ${qs[Math.floor(Math.random() * qs.length)]}`);
    },
  },
  {
    name: 'mathgame', aliases: ['math'], category: 'Games', cooldown: 3,
    description: 'Solve a quick math problem', usage: 'mathgame',
    async execute(ctx) {
      const a = Math.floor(Math.random() * 50) + 1;
      const b = Math.floor(Math.random() * 50) + 1;
      const op = ['+', '-', '*'][Math.floor(Math.random() * 3)];
      let answer;
      if (op === '+') answer = a + b;
      else if (op === '-') answer = a - b;
      else answer = a * b;
      ctx._mathAnswer = String(answer);
      await ctx.reply(`🧮 What is ${a} ${op} ${b}? Reply with the answer!`);
    },
  },
  {
    name: 'fortune', aliases: ['fortuneteller'], category: 'Games', cooldown: 3,
    description: 'Get your fortune told', usage: 'fortune',
    async execute(ctx) {
      const fortunes = [
        'A pleasant surprise is waiting for you. 🎁',
        'Your hard work will soon pay off. 💼',
        'Someone you miss will reach out soon. 💌',
        'Financial luck is on your side today. 💰',
        'A new friendship is forming. 👯',
        'Now is the perfect time to start something new. 🌱',
        'Trust your instincts — they won\'t lead you astray. 🧭',
        'A small risk could lead to a big reward. 🎲',
      ];
      await ctx.reply(`🔮 Fortune: ${fortunes[Math.floor(Math.random() * fortunes.length)]}`);
    },
  },
  {
    name: 'horoscope', aliases: ['zodiac'], category: 'Games', cooldown: 3,
    description: 'Get your daily horoscope', usage: 'horoscope [sign]',
    async execute(ctx) {
      const signs = ['Aries ♈', 'Taurus ♉', 'Gemini ♊', 'Cancer ♋', 'Leo ♌', 'Virgo ♍', 'Libra ♎', 'Scorpio ♏', 'Sagittarius ♐', 'Capricorn ♑', 'Aquarius ♒', 'Pisces ♓'];
      const sign = ctx.args[0] || signs[Math.floor(Math.random() * signs.length)];
      const predictions = [
        'Today is a great day to take a risk. 🚀',
        'Focus on your relationships — they need attention. 💞',
        'Money matters look promising. Check your bank with !balance. 💰',
        'Take time for self-care today. You deserve it. 🧘',
        'Someone from your past may reappear. 👋',
        'Creativity is at its peak — make art, write, build. 🎨',
        'Communication is key. Speak clearly and listen well. 🗣️',
        'Adventure awaits — say yes to something new. 🗺️',
      ];
      await ctx.reply(`♐ Horoscope for ${sign}: ${predictions[Math.floor(Math.random() * predictions.length)]}`);
    },
  },
  {
    name: 'personality', aliases: ['persontest'], category: 'Games', cooldown: 5,
    description: 'A quick personality quiz', usage: 'personality',
    async execute(ctx) {
      const types = [
        { t: 'The Strategist', d: 'You plan ahead and always have a backup. Perfect for !crime and !heist.' },
        { t: 'The Gambler', d: 'You love risk. !slots, !dice, !jackpot are your playground. 🎰' },
        { t: 'The Worker', d: 'Steady and reliable. !work and !daily are your best friends. 💼' },
        { t: 'The Social Butterfly', d: '!marry, !bestie, !hug — you know everyone. 🦋' },
        { t: 'The Collector', d: '!inventory, !pets, !vehiclecollection — you gather them all. 🎒' },
        { t: 'The Explorer', d: '!hunt, !fish, !mine — the wilds call your name. 🌲' },
      ];
      const p = types[Math.floor(Math.random() * types.length)];
      await ctx.reply(`🎭 Personality: ${p.t}\n${p.d}`);
    },
  },
  {
    name: 'iqtest', aliases: ['iq'], category: 'Games', cooldown: 5,
    description: 'A fun (not real) IQ test', usage: 'iqtest',
    async execute(ctx) {
      const score = Math.floor(Math.random() * 41) + 60;
      let label;
      if (score >= 130) label = 'Genius 🧠';
      else if (score >= 110) label = 'Above average 📈';
      else if (score >= 90) label = 'Average 📊';
      else if (score >= 70) label = 'Below average 📉';
      else label = 'Needs more coffee ☕';
      await ctx.reply(`🧠 Your IQ score: ${score}\n${label}\n(For entertainment only — not a real IQ test.)`);
    },
  },
  {
    name: 'emojify', aliases: ['emojies'], category: 'Games', cooldown: 3,
    description: 'Turn text into emojis', usage: 'emojify <text>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}emojify <your text>`);
      const map = {
        a: '🅰️', b: '🅱️', c: '🅲', d: '🅳', e: '🅴', f: '🅵', g: '🅶', h: '🅷', i: '🅸', j: '🅹',
        k: '🅺', l: '🅻', m: '🅼', n: '🅽', o: '🅾️', p: '🅿️', q: '🆀', r: '🆁', s: '🆂', t: '🆃',
        u: '🆄', v: '🆅', w: '🆆', x: '🆇', y: '🆈', z: '🆉', ' ': '  ',
        '!': '❗', '?': '❓', '.': '⏹️', ',': '⏸️', '0': '0️⃣', '1': '1️⃣', '2': '2️⃣', '3': '3️⃣',
        '4': '4️⃣', '5': '5️⃣', '6': '6️⃣', '7': '7️⃣', '8': '8️⃣', '9': '9️⃣',
      };
      const result = String(ctx.rawArgs).toLowerCase().split('').map((ch) => map[ch] || ch).join('');
      await ctx.reply(result.slice(0, 2000));
    },
  },
  {
    name: 'randomfact', aliases: ['fact'], category: 'Games', cooldown: 3,
    description: 'A random interesting fact', usage: 'randomfact',
    async execute(ctx) {
      const facts = [
        'Octopuses have three hearts. 🐙',
        'Honey never spoils — archaeologists have found edible honey in ancient Egyptian tombs. 🍯',
        'A day on Venus is longer than a year on Venus. 🪐',
        'Bananas are berries, but strawberries are not. 🍌',
        'Wombat poop is cube-shaped. 💩',
        'Sea otters hold hands when they sleep so they don\'t drift apart. 🦦',
        'The Eiffel Tower can be 15 cm taller in summer due to thermal expansion. 🗼',
        'Sharks are older than trees. 🦈',
      ];
      await ctx.reply(`📚 Random fact: ${facts[Math.floor(Math.random() * facts.length)]}`);
    },
  },
  {
    name: 'randomnumber', aliases: ['rand'], category: 'Games', cooldown: 3,
    description: 'Generate a random number', usage: 'randomnumber [max]',
    async execute(ctx) {
      const max = ctx.args[0] ? ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Max') : 100;
      if (max > 1000000) throw new Error('Max must be 1,000,000 or less.');
      const n = Math.floor(Math.random() * max) + 1;
      await ctx.reply(`🎲 Random number (1-${max}): ${n}`);
    },
  },
  {
    name: 'randomcolor', aliases: ['color'], category: 'Games', cooldown: 3,
    description: 'A random color', usage: 'randomcolor',
    async execute(ctx) {
      const colors = ['Red 🔴', 'Blue 🔵', 'Green 🟢', 'Yellow 🟡', 'Purple 🟣', 'Orange 🟠', 'Pink 🟥', 'Brown 🟤', 'Black ⚫', 'White ⚪', 'Cyan 🔷', 'Magenta 🟪'];
      await ctx.reply(`🎨 Random color: ${colors[Math.floor(Math.random() * colors.length)]}`);
    },
  },
  {
    name: 'randomcountry', aliases: ['country'], category: 'Games', cooldown: 3,
    description: 'A random country', usage: 'randomcountry',
    async execute(ctx) {
      const countries = [
        'Japan 🇯🇵', 'Brazil 🇧🇷', 'Canada 🇨🇦', 'Egypt 🇪🇬', 'France 🇫🇷', 'Germany 🇩🇪',
        'India 🇮🇳', 'Italy 🇮🇹', 'Mexico 🇲🇽', 'Norway 🇳🇴', 'South Africa 🇿🇦', 'Spain 🇪🇸',
        'Thailand 🇹🇭', 'Australia 🇦🇺', 'Iceland 🇮🇸', 'Jamaica 🇯🇲', 'Kenya 🇰🇪', 'Peru 🇵🇪',
      ];
      await ctx.reply(`🌍 Random country: ${countries[Math.floor(Math.random() * countries.length)]}`);
    },
  },
  {
    name: 'hotornot', aliases: ['hot'], category: 'Games', cooldown: 3,
    description: 'Rate someone\'s attractiveness 1-10', usage: 'hotornot @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to rate: ${ctx.prefix}hotornot @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const score = Math.floor(Math.random() * 11);
      const img = await cards.renderHotOrNot(ctx.user, target, score);
      if (img) {
        await ctx.replyAttachment(img, `🔥 ${ctx.user.name} rates ${target.name}: ${score}/10 ${'❤️'.repeat(score)}${'🤍'.repeat(10 - score)}`);
      } else {
        const stars = '❤️'.repeat(score) + '🤍'.repeat(10 - score);
        await ctx.reply(`🔥 ${ctx.user.name} rates ${target.name}: ${score}/10 ${stars}`);
      }
    },
  },
  {
    name: 'guessage', aliases: ['age'], category: 'Games', cooldown: 3,
    description: 'Guess someone\'s age', usage: 'guessage @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to guess their age: ${ctx.prefix}guessage @tag`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const guess = Math.floor(Math.random() * 40) + 15;
      const img = await cards.renderGuessAge(ctx.user, target, guess);
      if (img) {
        await ctx.replyAttachment(img, `🎂 I guess ${target.name} is ${guess} years old.`);
      } else {
        await ctx.reply(`🎂 I guess ${target.name} is ${guess} years old.`);
      }
    },
  },
];
