import { pickChibiLine } from '../pet/pet-dialogue'
import type { ExpressionName, GestureName } from '../avatar-rig/engine'
import type { PetMotionName, PetReactionName } from '../pet/pet-sprites'
import type { TerminalGuideEvent } from './terminal-dialogue'

export interface TerminalWorkItem {
  id: string
  title: string
  summary: string
  url: string
  provider: string
}

export interface TerminalBlogItem {
  slug: string
  title: string
  date: string
  emoji: string
  readingMinutes: number
  tags: string[]
}

export interface TerminalDataPayload {
  home?: boolean
  portrait?: boolean
  profile: {
    handle: string
    fullHandle: string
    pronunciation: string
    username: string
    role: string
    location: string
    githubUrl: string
  }
  careerHistory: ReadonlyArray<{
    organization: string
    period: string
    role: string
  }>
  educationHistory: ReadonlyArray<{
    institution: string
    degree: string
    period: string
  }>
  certifications: ReadonlyArray<{
    name: string
    date?: string
  }>
  contactSnippet: string
  works: ReadonlyArray<TerminalWorkItem>
  posts: ReadonlyArray<TerminalBlogItem>
}

export interface TerminalOutputLine {
  kind: 'system' | 'output' | 'accent' | 'error' | 'link' | 'ascii'
  text: string
  href?: string
  external?: boolean
  stageCmd?: string
}

export interface TerminalPetEffect {
  action: 'summon' | 'dismiss' | 'motion' | 'reaction'
  motion?: PetMotionName
  reaction?: PetReactionName
  durationMs?: number
  bubble?: string
}

export interface TerminalExecResult {
  lines: TerminalOutputLine[]
  expression: ExpressionName
  gesture?: GestureName
  talkMs?: number
  moodLabel: string
  clear?: boolean
  theme?: 'day' | 'night' | 'auto'
  petEffect?: TerminalPetEffect
  guideEvent?: TerminalGuideEvent
  guideDetail?: string
}

export interface TerminalSessionState {
  petCount: number
  sudoCount: number
  history: string[]
  scene: 'day' | 'night'
  themeMode: 'day' | 'night' | 'auto'
}

const CORE_COMMANDS = [
  'help',
  'whoami',
  'about',
  'skills',
  'ls',
  'open',
  'blog',
  'github',
  'date',
  'theme',
  'clear',
  'pet',
  'chibi',
  'sudo',
  'exit',
] as const

const HIDDEN_COMMANDS = [
  'uname',
  'coffee',
  'konami',
  'ping',
  'echo',
  'pwd',
  'history',
  'cat',
] as const

const WORK_ALIASES: Record<string, string> = {
  'asynct(vrm)': 'async_vrm',
  asynctvrm: 'async_vrm',
  'asynct-vrm': 'async_vrm',
  vrm: 'async_vrm',
  'asynct.tokyo': 'portfolio',
  'asynctp.tokyo': 'portfolio',
  asyncttokyo: 'portfolio',
  monkey: 'monkey-lang',
}

function getTokyoTimeInfo(): { time: string; date: string; hour: number } {
  const now = new Date()
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  })
  const time = timeFmt.format(now)
  const date = dateFmt.format(now)
  const hour = Number(time.slice(0, 2))
  return { time, date, hour }
}

export function computeTokyoScene(): 'day' | 'night' {
  const { hour } = getTokyoTimeInfo()
  return hour < 6 || hour >= 18 ? 'night' : 'day'
}

export function completeTerminalInput(
  rawInput: string,
  data: TerminalDataPayload,
): { completed: string; suggestions: string[] } {
  const commands = data.portrait ? [...CORE_COMMANDS, 'talk'] : [...CORE_COMMANDS]
  const trimmedStart = rawInput.trimStart()
  if (!trimmedStart) {
    return { completed: rawInput, suggestions: commands }
  }

  const parts = trimmedStart.split(/\s+/)
  const hasTrailingSpace = /\s$/.test(rawInput)

  if (parts.length === 1 && !hasTrailingSpace) {
    const prefix = (parts[0] ?? '').toLowerCase()
    const matches = commands.filter((c) => c.startsWith(prefix))
    if (matches.length === 1) {
      const m = matches[0]!
      const needsArg =
        m === 'open' || m === 'theme' || m === 'pet' || m === 'chibi' || m === 'sudo'
      return {
        completed: needsArg ? `${m} ` : m,
        suggestions: matches,
      }
    }
    return { completed: rawInput, suggestions: matches }
  }

  const cmd = (parts[0] ?? '').toLowerCase()
  const argPrefix = hasTrailingSpace ? '' : (parts[1] ?? '').toLowerCase()

  let candidates: string[] = []
  if (cmd === 'open') {
    candidates = [
      ...data.works.map((w) => w.id),
      'about',
      'works',
      'blog',
      'github',
    ]
  } else if (cmd === 'theme') {
    candidates = ['day', 'night', 'auto']
  } else if (cmd === 'ls') {
    candidates = ['projects', 'blog']
  } else if (cmd === 'chibi' || cmd === 'pet') {
    candidates = ['summon', 'asynct', 'bye']
  } else if (cmd === 'sudo') {
    candidates = ['coffee', 'sandwich', 'nap', 'vibes']
  } else if (cmd === 'cat') {
    candidates = ['about.txt', 'skills.md']
  }

  const matches = candidates.filter((c) =>
    c.toLowerCase().startsWith(argPrefix),
  )
  if (matches.length === 1) {
    return {
      completed: `${cmd} ${matches[0]!}`,
      suggestions: matches,
    }
  }
  return { completed: rawInput, suggestions: matches }
}

export function executeTerminalCommand(
  rawInput: string,
  data: TerminalDataPayload,
  state: TerminalSessionState,
  chibiActive = false,
): TerminalExecResult {
  const trimmed = rawInput.trim()
  if (!trimmed) {
    return {
      lines: [],
      expression: 'smile',
      moodLabel: 'READY',
      guideEvent: 'run_empty',
    }
  }

  const tokens = trimmed.split(/\s+/)
  const cmd = (tokens[0] ?? '').toLowerCase()
  const args = tokens.slice(1)
  const argStr = args.join(' ')
  const argLower = argStr.toLowerCase()

  if (cmd === 'help' || cmd === '?') {
    return {
      lines: [
        { kind: 'accent', text: 'asynctOS — Available Commands' },
        {
          kind: 'output',
          text: '  whoami              Developer profile',
          stageCmd: 'whoami',
        },
        {
          kind: 'output',
          text: '  about               Career history & education',
          stageCmd: 'about',
        },
        {
          kind: 'output',
          text: '  skills              Certifications & benchmarks',
          stageCmd: 'skills',
        },
        {
          kind: 'output',
          text: '  ls projects         List works by asynct',
          stageCmd: 'ls projects',
        },
        {
          kind: 'output',
          text: '  open sabidb         Inspect a project (e.g. open sabidb)',
          stageCmd: 'open sabidb',
        },
        {
          kind: 'output',
          text: '  blog                Engineering blog posts',
          stageCmd: 'blog',
        },
        {
          kind: 'output',
          text: '  github              GitHub profile',
          stageCmd: 'github',
        },
        ...(data.portrait ? [
          { kind: 'output' as const, text: '  talk                Say hello to the guide', stageCmd: 'talk' },
        ] : []),
        {
          kind: 'output',
          text: '  chibi summon|asynct|bye  Call, pat or dismiss the desktop pet',
          stageCmd: 'chibi summon',
        },
        {
          kind: 'output',
          text: '  theme day|night|auto  Switch asynctOS sky & lighting',
          stageCmd: 'theme night',
        },
        {
          kind: 'output',
          text: '  date                Live Tokyo (JST) clock & scene',
          stageCmd: 'date',
        },
        {
          kind: 'output',
          text: '  sudo coffee         Try a harmless pseudo-sudo command',
          stageCmd: 'sudo coffee',
        },
        {
          kind: 'output',
          text: '  clear               Clear terminal log',
          stageCmd: 'clear',
        },
        {
          kind: 'system',
          text: 'Click any line above or chip below to run it.',
        },
      ],
      expression: 'smile',
      gesture: 'nod',
      talkMs: 900,
      moodLabel: 'HELP',
      guideEvent: 'run_help',
      petEffect: { action: 'motion', motion: 'review', durationMs: 2200 },
    }
  }

  if (cmd === 'whoami') {
    const p = data.profile
    return {
      lines: [
        { kind: 'accent', text: `Developer: ${p.fullHandle}` },
        { kind: 'output', text: `Role:      ${p.role}` },
        { kind: 'output', text: `Location:  ${p.location}` },
        { kind: 'output', text: 'Interests: Databases, Systems & Cloud' },
        {
          kind: 'link',
          text: 'Building:  sabidb — an RDBMS in Rust',
          href: '/works#sabidb',
        },
        {
          kind: 'link',
          text: `GitHub:    @${p.username}`,
          href: p.githubUrl,
          external: true,
        },
      ],
      expression: 'confident',
      gesture: 'confident',
      talkMs: 950,
      moodLabel: 'INTRO',
      guideEvent: 'run_whoami',
      petEffect: { action: 'motion', motion: 'running', durationMs: 2000 },
    }
  }

  if (
    cmd === 'about' ||
    (cmd === 'cat' && (argLower === 'about.txt' || argLower === 'about'))
  ) {
    const lines: TerminalOutputLine[] = [
      { kind: 'accent', text: `Career Timeline — ${data.profile.fullHandle}` },
      ...data.careerHistory.map((c) => ({
        kind: 'output' as const,
        text: `  • ${c.organization} (${c.period}) — ${c.role}`,
      })),
      { kind: 'accent', text: 'Education' },
      ...data.educationHistory.map((e) => ({
        kind: 'output' as const,
        text: `  • ${e.institution} — ${e.degree} (${e.period})`,
      })),
      { kind: 'system', text: `Contact: ${data.contactSnippet}` },
      { kind: 'link', text: 'Open full /about window →', href: '/about' },
    ]
    return {
      lines,
      expression: 'smile',
      gesture: 'nod',
      talkMs: 1050,
      moodLabel: 'BIO',
      guideEvent: 'run_about',
    }
  }

  if (
    cmd === 'skills' ||
    (cmd === 'cat' && (argLower === 'skills.md' || argLower === 'skills'))
  ) {
    const lines: TerminalOutputLine[] = [
      {
        kind: 'accent',
        text: `Certifications & Benchmarks — ${data.profile.fullHandle} (${data.certifications.length})`,
      },
      ...data.certifications.map((c) => ({
        kind: 'output' as const,
        text: c.date ? `  ◆ ${c.name} [${c.date}]` : `  ◆ ${c.name}`,
      })),
      { kind: 'link', text: 'View /about#skills →', href: '/about#skills' },
    ]
    return {
      lines,
      expression: 'confident',
      gesture: 'nod',
      talkMs: 950,
      moodLabel: 'SKILLS',
      guideEvent: 'run_skills',
    }
  }

  if (cmd === 'ls') {
    if (
      argLower === 'projects' ||
      argLower === 'projects/' ||
      argLower === 'works'
    ) {
      const lines: TerminalOutputLine[] = [
        {
          kind: 'accent',
          text: `${data.profile.fullHandle}'s projects/ (${data.works.length} items)`,
        },
        ...data.works.map((w) => ({
          kind: 'output' as const,
          text: `  ${w.id.padEnd(13)} ${w.title} — ${w.summary}`,
          stageCmd: `open ${w.id}`,
        })),
        {
          kind: 'system',
          text: 'Click any project above to run `open <project>`.',
        },
      ]
      return {
        lines,
        expression: 'confident',
        gesture: 'nod',
        talkMs: 850,
        moodLabel: 'WORKS',
        guideEvent: 'run_ls_projects',
      }
    }
    if (argLower === 'blog' || argLower === 'blog/') {
      return executeTerminalCommand('blog', data, state)
    }
    return {
      lines: [
        { kind: 'accent', text: '/home/asynct' },
        { kind: 'output', text: '  about.txt     Developer career & bio', stageCmd: 'about' },
        { kind: 'output', text: '  skills.md     Certifications & benchmarks', stageCmd: 'skills' },
        { kind: 'output', text: '  projects/     Works by asynct', stageCmd: 'ls projects' },
        { kind: 'output', text: '  blog/         Engineering blog posts', stageCmd: 'blog' },
        { kind: 'output', text: '  github.lnk    GitHub profile', stageCmd: 'github' },
        { kind: 'system', text: 'Click any item above to run its command.' },
      ],
      expression: 'neutral',
      talkMs: 650,
      moodLabel: 'LIST',
      guideEvent: 'run_ls',
    }
  }

  if (cmd === 'open') {
    if (!argLower) {
      return {
        lines: [
          {
            kind: 'error',
            text: 'Usage: open <project> (e.g. open sabidb, open mikanos, open about)',
          },
          ...data.works.map((w) => ({
            kind: 'system' as const,
            text: `  → open ${w.id} (${w.title})`,
            stageCmd: `open ${w.id}`,
          })),
        ],
        expression: 'thinking',
        gesture: 'thinking',
        talkMs: 700,
        moodLabel: 'USAGE',
        guideEvent: 'error_usage',
      }
    }

    if (
      argLower === 'about' ||
      argLower === 'works' ||
      argLower === 'blog'
    ) {
      const target = `/${argLower}`
      return {
        lines: [
          { kind: 'accent', text: `Ready to open ${target}` },
          { kind: 'link', text: `Open ${target} →`, href: target },
        ],
        expression: 'happy',
        gesture: 'nod',
        talkMs: 750,
        moodLabel: 'LINK',
        guideEvent: 'run_open_page',
      }
    }

    if (argLower === 'github') {
      return executeTerminalCommand('github', data, state)
    }

    const normalized = WORK_ALIASES[argLower] ?? argLower
    const match = data.works.find(
      (w) =>
        w.id.toLowerCase() === normalized ||
        w.title.toLowerCase() === argLower,
    )
    if (!match) {
      return {
        lines: [
          { kind: 'error', text: `Project not found: ${argStr}` },
          {
            kind: 'system',
            text: `Available: ${data.works.map((w) => w.id).join(', ')}`,
            stageCmd: 'ls projects',
          },
        ],
        expression: 'troubled',
        gesture: 'thinking',
        talkMs: 750,
        moodLabel: 'NOT FOUND',
        guideEvent: 'error_usage',
      }
    }

    return {
      lines: [
        { kind: 'accent', text: `▶ ${match.title} [${match.id}]` },
        { kind: 'output', text: match.summary },
        {
          kind: 'link',
          text: `Open in asynctOS Works (/works#${match.id}) →`,
          href: `/works#${match.id}`,
        },
        {
          kind: 'link',
          text: `View on ${match.provider} (${match.url})`,
          href: match.url,
          external: true,
        },
      ],
      expression: 'happy',
      gesture: 'cheer',
      talkMs: 1000,
      moodLabel: match.id.toUpperCase(),
      guideEvent: 'run_open_work',
      guideDetail: match.title,
      petEffect: {
        action: 'reaction',
        reaction: 'pointing',
        durationMs: 2200,
        bubble: `Check out ${match.id}! ✦`,
      },
    }
  }

  if (cmd === 'blog') {
    const recent = data.posts.slice(0, 6)
    const lines: TerminalOutputLine[] = [
      {
        kind: 'accent',
        text: `Engineering Blog by ${data.profile.fullHandle} (${data.posts.length} posts — latest ${recent.length})`,
      },
      ...recent.map((p) => ({
        kind: 'link' as const,
        text: `  ${p.emoji} [${p.date}] ${p.title} (${p.readingMinutes}m) →`,
        href: `/blog/${p.slug}`,
      })),
      { kind: 'link', text: 'Browse all posts at /blog →', href: '/blog' },
    ]
    return {
      lines,
      expression: 'thinking',
      gesture: 'nod',
      talkMs: 950,
      moodLabel: 'BLOG',
      guideEvent: 'run_blog',
    }
  }

  if (cmd === 'github') {
    return {
      lines: [
        {
          kind: 'accent',
          text: `GitHub · ${data.profile.fullHandle} (@${data.profile.username})`,
        },
        {
          kind: 'output',
          text: 'Rust DB, OSDev, interpreters, dotfiles & asynctOS source.',
        },
        {
          kind: 'link',
          text: `Open ${data.profile.githubUrl}`,
          href: data.profile.githubUrl,
          external: true,
        },
      ],
      expression: 'happy',
      gesture: 'confident',
      talkMs: 850,
      moodLabel: 'GITHUB',
      guideEvent: 'run_github',
    }
  }

  if (cmd === 'date') {
    const info = getTokyoTimeInfo()
    return {
      lines: [
        {
          kind: 'accent',
          text: `Tokyo (Asia/Tokyo · JST): ${info.date} ${info.time}`,
        },
        {
          kind: 'output',
          text: `Scene: ${state.scene} (mode: ${state.themeMode})`,
        },
      ],
      expression: 'smile',
      talkMs: 650,
      moodLabel: 'CLOCK',
      guideEvent: 'run_date',
    }
  }

  if (cmd === 'theme') {
    if (!argLower) {
      return {
        lines: [
          {
            kind: 'output',
            text: `Current scene: ${state.scene} (mode: ${state.themeMode})`,
          },
          {
            kind: 'system',
            text: 'Usage: theme day | theme night | theme auto',
            stageCmd: state.scene === 'night' ? 'theme day' : 'theme night',
          },
        ],
        expression: 'smile',
        talkMs: 600,
        moodLabel: 'THEME',
        guideEvent: 'error_usage',
      }
    }
    if (argLower === 'day' || argLower === 'night' || argLower === 'auto') {
      const resolved = argLower === 'auto' ? computeTokyoScene() : argLower
      return {
        lines: [
          {
            kind: 'accent',
            text:
              argLower === 'auto'
                ? `Theme set to auto (Tokyo clock → ${resolved}).`
                : `Switched asynctOS scene to ${argLower}.`,
          },
        ],
        expression: resolved === 'night' ? 'eyes_closed' : 'happy',
        gesture: resolved === 'night' ? 'nod' : 'cheer',
        talkMs: 800,
        moodLabel: resolved.toUpperCase(),
        theme: argLower,
        guideEvent:
          argLower === 'night'
            ? 'run_theme_night'
            : argLower === 'day'
              ? 'run_theme_day'
              : 'run_theme_auto',
      }
    }
    return {
      lines: [
        { kind: 'error', text: `Unknown theme mode: ${argStr}` },
        {
          kind: 'system',
          text: 'Valid options: day, night, auto',
          stageCmd: 'theme night',
        },
      ],
      expression: 'troubled',
      talkMs: 650,
      moodLabel: 'THEME?',
      guideEvent: 'error_usage',
    }
  }

  if (cmd === 'clear') {
    return {
      lines: [],
      expression: 'smile',
      moodLabel: 'CLEAN',
      clear: true,
      guideEvent: 'run_clear',
    }
  }

  if (data.portrait && ['talk', 'hello', 'hi'].includes(cmd)) {
    return { lines: [], expression: 'smile', moodLabel: 'HI', guideEvent: 'tap' }
  }

  if (cmd === 'pet' || cmd === 'chibi') {
    if (argLower === 'summon') {
      if (!chibiActive) state.petCount = 0
      return {
        lines: [
          { kind: 'accent', text: 'Chibi is on the desktop.' },
          { kind: 'system', text: 'chibi asynct  ·  Say hi', stageCmd: 'chibi asynct' },
          { kind: 'system', text: 'chibi bye     ·  Dismiss', stageCmd: 'chibi bye' },
        ],
        expression: 'happy',
        moodLabel: 'PET ON',
        guideEvent: 'run_pet_summon',
        petEffect: { action: 'summon', bubble: pickChibiLine(state.scene) },
      }
    }
    if (!chibiActive && ['', 'asynct', 'avatar', 'bye'].includes(argLower)) {
      return {
        lines: [{ kind: 'system', text: 'Chibi is away. Run `chibi summon` to call her.', stageCmd: 'chibi summon' }],
        expression: 'neutral',
        moodLabel: 'PET OFF',
      }
    }
    if (argLower === 'bye') {
      const bubble = pickChibiLine('bye')
      return {
        lines: [
          {
            kind: 'system',
            text: `Chibi: ${bubble}`,
          },
        ],
        expression: 'smile',
        gesture: 'bow',
        talkMs: 750,
        moodLabel: 'PET OFF',
        guideEvent: 'run_pet_bye',
        petEffect: { action: 'dismiss', bubble },
      }
    }
    if (
      argLower &&
      argLower !== 'asynct' &&
      argLower !== 'avatar'
    ) {
      return {
        lines: [
          {
            kind: 'output',
            text: `Unknown pet subcommand "${argStr}". Use \`pet summon\`, \`pet asynct\`, or \`pet bye\`.`,
            stageCmd: 'chibi summon',
          },
        ],
        expression: 'thinking',
        talkMs: 650,
        moodLabel: 'PET?',
        guideEvent: 'error_usage',
        petEffect: { action: 'reaction', reaction: 'thinking', durationMs: 2000 },
      }
    }
    state.petCount += 1
    const bubble = pickChibiLine('pat')
    return {
      lines: [{ kind: 'accent', text: `Chibi: ${bubble}` }],
      expression: 'happy',
      moodLabel: 'PET ON',
      guideEvent: 'run_pet_asynct',
      petEffect: state.petCount === 2
        ? { action: 'motion', motion: 'jumping', durationMs: 1100, bubble }
        : {
            action: 'reaction',
            reaction: state.petCount === 1 ? 'smile' : 'guts',
            durationMs: 2200,
            bubble,
          },
    }
  }

  if (cmd === 'sudo') {
    state.sudoCount += 1
    if (argLower === 'coffee' || argLower === 'tea') {
      return {
        lines: [
          {
            kind: 'accent',
            text: '☕ Access granted for caffeine only. One virtual Tokyo pour-over coming up.',
          },
        ],
        expression: 'happy',
        gesture: 'cheer',
        talkMs: 900,
        moodLabel: 'BREW',
        guideEvent: 'run_sudo_ok',
        petEffect: {
          action: 'reaction',
          reaction: 'guts',
          durationMs: 2200,
          bubble: '☕ Coffee break!',
        },
      }
    }
    if (argLower === 'sandwich') {
      return {
        lines: [
          {
            kind: 'accent',
            text: '🥪 Okay, fine. One pixel-art konbini egg sandwich, no root required.',
          },
        ],
        expression: 'confident',
        gesture: 'cheer',
        talkMs: 900,
        moodLabel: 'SNACK',
        guideEvent: 'run_sudo_ok',
        petEffect: {
          action: 'reaction',
          reaction: 'guts',
          durationMs: 2200,
          bubble: '🥪 Konbini sandwich!',
        },
      }
    }
    if (argLower === 'nap') {
      return {
        lines: [
          {
            kind: 'accent',
            text: '🌙 Permission granted. The nightly jobs can wait.',
          },
        ],
        expression: 'eyes_closed',
        gesture: 'nod',
        talkMs: 850,
        moodLabel: 'REST',
        guideEvent: 'run_sudo_ok',
      }
    }
    if (argLower === 'vibes') {
      return {
        lines: [
          {
            kind: 'accent',
            text: '✦ Retro desktop vibes verified at 100%.',
          },
        ],
        expression: 'happy',
        gesture: 'cheer',
        talkMs: 850,
        moodLabel: 'VIBES',
        guideEvent: 'run_sudo_ok',
      }
    }
    return {
      lines: [
        {
          kind: 'error',
          text:
            state.sudoCount > 1
              ? `[sudo] Still nope (#${state.sudoCount}). Visitor is not in the sudoers file.`
              : '[sudo] Permission denied: visitor is not in the sudoers file.',
        },
        {
          kind: 'system',
          text: 'Try a harmless pseudo-command like `sudo coffee` or `sudo sandwich`.',
          stageCmd: 'sudo coffee',
        },
      ],
      expression: 'troubled',
      gesture: 'thinking',
      talkMs: 900,
      moodLabel: 'NO SUDO',
      guideEvent: 'run_sudo_denied',
      petEffect: {
        action: 'motion',
        motion: 'failed',
        durationMs: 2400,
        bubble: 'Permission denied...',
      },
    }
  }

  if (cmd === 'exit' || cmd === 'quit') {
    const exitLinks: TerminalOutputLine[] = []
    if (!data.home) {
      exitLinks.push({ kind: 'link', text: '← Return to Home (/)', href: '/' })
    } else {
      exitLinks.push({ kind: 'link', text: 'Browse /works →', href: '/works' })
    }
    return {
      lines: [
        {
          kind: 'accent',
          text: 'Session parked. Thanks for visiting asynctOS.',
        },
        ...exitLinks,
      ],
      expression: 'smile',
      gesture: 'bow',
      talkMs: 1000,
      moodLabel: 'BYE',
      guideEvent: 'run_exit',
      petEffect: {
        action: 'reaction',
        reaction: 'bow',
        durationMs: 2200,
        bubble: 'See you! ♪',
      },
    }
  }

  // Hidden Easter-Egg commands
  if (cmd === 'neofetch' || cmd === 'fastfetch') {
    return {
      lines: [
        { kind: 'ascii', text: '  ╔═══╗   asynct@asynctOS' },
        { kind: 'ascii', text: `  ║ ✦ ║   Owner:  ${data.profile.fullHandle} (Guide: ${data.profile.handle})` },
        { kind: 'ascii', text: `  ╚═╦═╝   City: ${data.profile.location}` },
        { kind: 'ascii', text: `    ╩     Scene:  ${state.scene} (${state.themeMode})` },
        {
          kind: 'ascii',
          text: `          Works:  ${data.works.length} repos · Blog: ${data.posts.length} posts`,
        },
        { kind: 'ascii', text: '          Avatar: 2.5D WebGL2 + Chibi Sprite' },
      ],
      expression: 'confident',
      gesture: 'confident',
      talkMs: 1000,
      moodLabel: 'SPECS',
      guideEvent: 'run_neofetch',
      petEffect: {
        action: 'reaction',
        reaction: 'amazed',
        durationMs: 2400,
        bubble: 'Cool specs! ✦',
      },
    }
  }

  if (cmd === 'uname') {
    return {
      lines: [
        {
          kind: 'output',
          text: 'asynctOS 4.0.0-tokyo WebGL2 x86_64 RetroDesktop',
        },
      ],
      expression: 'neutral',
      talkMs: 650,
      moodLabel: 'KERNEL',
      guideEvent: 'run_easter',
    }
  }

  if (cmd === 'coffee' || cmd === 'tea') {
    const nightLine =
      state.scene === 'night'
        ? '☕ Brewing a midnight decaf drip under the Tokyo neon skyline...'
        : '☕ Fresh pour-over ready. Good fuel for Rust & TypeScript.'
    return {
      lines: [{ kind: 'accent', text: nightLine }],
      expression: 'happy',
      gesture: 'cheer',
      talkMs: 900,
      moodLabel: 'COFFEE',
      guideEvent: 'run_easter',
    }
  }

  if (cmd === 'konami') {
    return {
      lines: [
        {
          kind: 'accent',
          text: '↑ ↑ ↓ ↓ ← → ← → B A — +30 Retro Lives unlocked.',
        },
        { kind: 'system', text: 'Secret club member verified.' },
      ],
      expression: 'happy',
      gesture: 'cheer',
      talkMs: 950,
      moodLabel: 'SECRET',
      guideEvent: 'run_easter',
    }
  }

  if (cmd === 'ping') {
    return {
      lines: [
        {
          kind: 'output',
          text: 'PONG from asynct.local: seq=1 ttl=64 time=0.42ms',
        },
      ],
      expression: 'smile',
      gesture: 'nod',
      talkMs: 600,
      moodLabel: 'PONG',
      guideEvent: 'run_easter',
    }
  }

  if (cmd === 'pwd') {
    return {
      lines: [{ kind: 'output', text: '/home/asynct' }],
      expression: 'neutral',
      talkMs: 500,
      moodLabel: 'PWD',
      guideEvent: 'run_easter',
    }
  }

  if (cmd === 'echo') {
    return {
      lines: [{ kind: 'output', text: argStr }],
      expression: 'smile',
      talkMs: 550,
      moodLabel: 'ECHO',
      guideEvent: 'run_easter',
    }
  }

  if (cmd === 'history') {
    const recent = state.history.slice(-10)
    return {
      lines:
        recent.length > 0
          ? recent.map((h, i) => ({
              kind: 'output' as const,
              text: `  ${String(i + 1).padStart(2)}  ${h}`,
              stageCmd: h,
            }))
          : [{ kind: 'system', text: '(history empty)' }],
      expression: 'neutral',
      talkMs: 600,
      moodLabel: 'HISTORY',
      guideEvent: 'run_easter',
    }
  }

  // Helpful suggestion for typos
  const allCmds: readonly string[] = [...CORE_COMMANDS, ...HIDDEN_COMMANDS]
  const close = allCmds.find((c) => c.startsWith(cmd.slice(0, 2)))
  return {
    lines: [
      { kind: 'error', text: `asynctOS: command not found: ${cmd}` },
      {
        kind: 'system',
        text: close
          ? `Did you mean \`${close}\`? Click here to run it, or type \`help\`.`
          : 'Click here to run `help` for available commands.',
        stageCmd: close ?? 'help',
      },
    ],
    expression: 'thinking',
    gesture: 'thinking',
    talkMs: 750,
    moodLabel: 'HUH?',
    guideEvent: 'error_not_found',
  }
}
