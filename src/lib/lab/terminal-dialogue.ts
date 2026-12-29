import type { ExpressionName, GestureName } from '../avatar-rig/engine'

export type TerminalGuideEvent =
  | 'tap'
  | 'poke'
  | 'poke_more'
  | 'run_empty'
  | 'run_help'
  | 'run_whoami'
  | 'run_about'
  | 'run_ls'
  | 'run_ls_projects'
  | 'run_open_work'
  | 'run_open_page'
  | 'run_skills'
  | 'run_blog'
  | 'run_github'
  | 'run_date'
  | 'run_pet_summon'
  | 'run_pet_asynct'
  | 'run_pet_bye'
  | 'run_theme_night'
  | 'run_theme_day'
  | 'run_theme_auto'
  | 'run_sudo_ok'
  | 'run_sudo_denied'
  | 'run_neofetch'
  | 'run_clear'
  | 'run_exit'
  | 'run_easter'
  | 'error_not_found'
  | 'error_usage'

export type VoiceEvent = 'tap' | 'poke' | 'poke_more' | 'idle'
type Context = { scene: 'day' | 'night'; chibiActive: boolean }

function line(text: string, expression: ExpressionName, gesture?: GestureName) {
  return { text, expression, gesture }
}

export const dialogue = {
  greeting: [
    line('Hey there.', 'smile'),
    line('Oh, hi! Nice to see you.', 'happy'),
    line('Welcome to my little corner of Tokyo.', 'smile'),
    line('Hi from the other side of the prompt.', 'smile'),
    line('Hello, world. And hello to you, too.', 'happy'),
    line('Hey. How’s your day going?', 'smile'),
    line('Glad you stopped by.', 'happy'),
    line('Hi! Make yourself at home.', 'smile'),
    line('Just popping in to say hi.', 'happy'),
    line('Welcome aboard.', 'smile'),
    line('Hey, what are you curious about today?', 'thinking'),
    line('Hello from Tokyo!', 'happy'),
    line('Nice to have some company.', 'smile'),
    line('Hey! What brings you here?', 'smile'),
    line('Hi. Take your time looking around.', 'smile'),
    line('A little wave from this little window.', 'happy'),
  ],
  tip: [
    line('Try `ls projects` for a tour of the projects.', 'smile'),
    line('Type `help` to see what you can do here.', 'smile'),
    line('Try `theme auto` to follow Tokyo time.', 'smile'),
    line('Curious about the tech behind the projects? Try `blog`.', 'thinking'),
    line('Type `date` to check the time in Tokyo.', 'smile'),
    line('Try `sudo coffee`. No password needed.', 'happy'),
    line('You can say hi to me with `talk`.', 'smile'),
    line('Try `skills` for certifications and benchmarks.', 'smile'),
  ],
  normal: [
    line('Oh, hey.', 'smile', 'nod'),
    line("Yep, I'm here.", 'happy', 'nod'),
    line('You found me.', 'smile'),
    line('I was just thinking.', 'thinking', 'thinking'),
    line('Just checking if I work?', 'confident'),
    line('I saved you a spot at the prompt.', 'smile', 'bow'),
    line('Curious what I can do? Try help.', 'confident', 'nod'),
    line('I like the sound of a busy keyboard.', 'happy'),
    line("There's a little room left in the scrollback.", 'smile'),
    line("I wonder what you'll type next.", 'thinking'),
    line('You can say hi from the terminal, too.', 'happy', 'nod'),
    line('That blinking cursor is very patient.', 'eyes_closed'),
  ],
  tech: [
    line('Sometimes I wonder what databases dream about.', 'thinking'),
    line('I have a soft spot for B-trees.', 'smile'),
    line('My favorite isolation level? It depends.', 'thinking', 'thinking'),
    line('Eventually consistent. Usually.', 'confident', 'nod'),
    line('I run entirely in your browser.', 'happy'),
    line('I like my queries short and my naps long.', 'eyes_closed'),
    line('The hardest part is still naming things.', 'troubled'),
    line("I count rows when I can't sleep.", 'smile'),
    line('A cache hit feels a little like déjà vu.', 'thinking'),
    line('One more index? Show me the query plan first.', 'confident'),
  ],
  day: [
    line('The water looks nice today.', 'smile'),
    line('I could watch these waves forever.', 'eyes_closed'),
    line('Somewhere between a pool and a screensaver.', 'thinking'),
    line('I wonder how deep that blue goes.', 'thinking'),
    line('The water looks warm. Any volunteers?', 'happy'),
    line('I think I left my sunglasses by the pool.', 'troubled'),
  ],
  night: [
    line('Tokyo looks good in purple.', 'happy'),
    line('I like this city better in pixels.', 'smile'),
    line('Neon lights and quiet terminals.', 'eyes_closed'),
    line("I wonder who's still up in those towers.", 'thinking'),
    line('Even the skyline has a dark mode.', 'confident'),
    line('I could use a window seat tonight.', 'smile'),
  ],
  chibi: [
    line("That little one? That's also me.", 'smile', 'nod'),
    line('She likes it down by the taskbar.', 'happy'),
    line('Same source code. Different build.', 'confident'),
    line("I think she's more popular than I am.", 'embarrassed'),
    line("Please don't feed her after midnight.", 'troubled'),
    line('She gets the whole screen. I get a window.', 'thinking'),
  ],
  rare: [
    line('01101000 01101001', 'happy'),
    line("I'm not a bug. I'm a feature.", 'confident', 'confident'),
    line('SELECT * FROM dreams;', 'eyes_closed'),
    line("Sometimes I think I'm just a collection of textures.", 'thinking'),
    line("Wait... who's moving my hair?", 'surprised'),
    line('If you can read this, the fourth wall is down.', 'surprised'),
  ],
  poke: [
    line('Still here.', 'smile'),
    line("Checking my reflexes? Everything's running smoothly.", 'confident'),
    line('Oh, one more thing?', 'surprised'),
    line('I felt that one.', 'happy', 'nod'),
    line('Ping received.', 'confident', 'nod'),
    line('Are we counting?', 'thinking'),
  ],
  poke_more: [
    line("Ah, we're load testing now.", 'surprised'),
    line('Should I start thinking about rate limits?', 'thinking'),
    line('429 Too Many Requests. Kidding.', 'smile'),
    line('Maybe I should implement debouncing.', 'thinking'),
    line('Okay. You win.', 'happy', 'bow'),
    line('I think my click counter needs a break.', 'surprised', 'cheer'),
  ],
}

function categoryFor(event: VoiceEvent, random: () => number, context: Context) {
  if (event === 'idle') return random() < 0.8 ? 'greeting' : 'tip'
  if (event !== 'tap') return event
  const roll = random()
  if (roll < 0.45) return 'normal'
  if (roll < 0.70) return 'tech'
  if (roll < 0.90) return context.scene
  if (roll < 0.98) return context.chibiActive ? 'chibi' : 'normal'
  return 'rare'
}

export function createDialoguePicker(random = Math.random) {
  const recent: string[] = []
  return {
    pick(event: VoiceEvent, context: Context) {
      const category = categoryFor(event, random, context)
      // Every pool has at least six lines, so filtering preserves category odds.
      const choices = dialogue[category].filter(({ text }) => !recent.includes(text))
      const cue = choices[Math.floor(random() * choices.length)]
      recent.push(cue.text)
      if (recent.length > 5) recent.shift()
      return { ...cue, category }
    },
  }
}
