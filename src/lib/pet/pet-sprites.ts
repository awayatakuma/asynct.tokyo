export const PET_FRAME_WIDTH = 160
export const PET_FRAME_HEIGHT = 200
export const PET_FOOT_Y = 188
export const PET_FOOT_OFFSET_RATIO = (PET_FRAME_HEIGHT - PET_FOOT_Y) / PET_FRAME_HEIGHT

export type PetMotionName =
  | 'idle'
  | 'running-right'
  | 'running-left'
  | 'waving'
  | 'jumping'
  | 'failed'
  | 'waiting'
  | 'running'
  | 'review'
  | 'look'

export interface PetMotionSpec {
  readonly name: PetMotionName
  readonly src: string
  readonly frames: number
  readonly fps: number
  readonly loop: boolean
  readonly label: string
  readonly note: string
}

export const PET_MOTIONS: Readonly<Record<PetMotionName, PetMotionSpec>> = {
  idle: {
    name: 'idle',
    src: '/pet/idle.webp',
    frames: 6,
    fps: 8,
    loop: true,
    label: 'Idle',
    note: '6@8',
  },
  'running-right': {
    name: 'running-right',
    src: '/pet/running-right.webp',
    frames: 8,
    fps: 12,
    loop: true,
    label: 'Run Right',
    note: '8@12',
  },
  'running-left': {
    name: 'running-left',
    src: '/pet/running-left.webp',
    frames: 8,
    fps: 12,
    loop: true,
    label: 'Run Left',
    note: '8@12',
  },
  waving: {
    name: 'waving',
    src: '/pet/waving.webp',
    frames: 4,
    fps: 8,
    loop: true,
    label: 'Waving',
    note: '4@8',
  },
  jumping: {
    name: 'jumping',
    src: '/pet/jumping.webp',
    frames: 5,
    fps: 10,
    loop: false,
    label: 'Jumping',
    note: '5@10',
  },
  failed: {
    name: 'failed',
    src: '/pet/failed.webp',
    frames: 8,
    fps: 8,
    loop: true,
    label: 'Failed',
    note: '8@8',
  },
  waiting: {
    name: 'waiting',
    src: '/pet/waiting.webp',
    frames: 6,
    fps: 8,
    loop: true,
    label: 'Waiting',
    note: '6@8',
  },
  running: {
    name: 'running',
    src: '/pet/running.webp',
    frames: 6,
    fps: 8,
    loop: true,
    label: 'Nodding',
    note: '6@8 · nod',
  },
  review: {
    name: 'review',
    src: '/pet/review.webp',
    frames: 6,
    fps: 8,
    loop: true,
    label: 'Review',
    note: '6@8',
  },
  look: {
    name: 'look',
    src: '/pet/look.webp',
    frames: 16,
    fps: 0,
    loop: false,
    label: 'Look 16-Dir',
    note: '16 dirs',
  },
}

export const PET_ANIMATED_MOTIONS: ReadonlyArray<PetMotionName> = [
  'idle',
  'running-right',
  'running-left',
  'waving',
  'jumping',
  'failed',
  'waiting',
  'running',
  'review',
]

export const PET_REACTIONS_SRC = '/pet/reactions.webp'
export const PET_REACTIONS_COUNT = 12

export const PET_REACTION_LIST = [
  'smile',
  'pointing',
  'idea',
  'surprised',
  'troubled',
  'angry',
  'smug',
  'thinking',
  'bow',
  'guts',
  'waving',
  'amazed',
] as const

export type PetReactionName = (typeof PET_REACTION_LIST)[number]

export const PET_REACTION_LABELS: Readonly<Record<PetReactionName, string>> = {
  smile: 'Smile',
  pointing: 'Pointing',
  idea: 'Idea',
  surprised: 'Surprised',
  troubled: 'Troubled',
  angry: 'Angry',
  smug: 'Smug',
  thinking: 'Thinking',
  bow: 'Bow',
  guts: 'Guts',
  waving: 'Wave',
  amazed: 'Amazed',
}

export function getReactionIndex(name: PetReactionName): number {
  return PET_REACTION_LIST.indexOf(name)
}

/**
 * Computes the 16-direction look frame index for /pet/look.webp:
 * 0 = straight up, clockwise -> 4 = right, 8 = down, 12 = left.
 */
export function computeLookDirection(dx: number, dy: number): number {
  const rad = Math.atan2(dx, -dy)
  const norm = ((rad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  return Math.round((norm / (Math.PI * 2)) * 16) % 16
}
