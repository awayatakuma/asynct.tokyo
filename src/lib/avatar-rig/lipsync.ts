export type VowelShape = 'a' | 'i' | 'u' | 'e' | 'o' | 'closed'

export interface LipSyncCue {
  readonly charIndex: number
  readonly startMs: number
  readonly endMs: number
  readonly open: number
  readonly wide: number
  readonly vowel: VowelShape
}

export interface LipSyncTimeline {
  readonly text: string
  readonly cues: readonly LipSyncCue[]
  readonly totalMs: number
  readonly totalSec: number
}

const VOWEL_TARGETS: Readonly<Record<VowelShape, readonly [number, number]>> = {
  a: [0.96, 0.12],
  i: [0.44, 0.85],
  u: [0.4, -0.75],
  e: [0.64, 0.5],
  o: [0.74, -0.6],
  closed: [0, 0],
}

const KANA_A = 'ぁあかがさざただなはばぱまゃやらわゎァアカガサザタダナハバパマャヤラワヮ'
const KANA_I = 'ぃいきぎしじちぢにひびぴみりゐィイキギシジチヂニヒビピミリヰ'
const KANA_U = 'ぅうくぐすずつづぬふぶぷむゅゆるゔゥウクグスズツヅヌフブプムュユルヴ'
const KANA_E = 'ぇえけげせぜてでねへべぺめれゑェエケゲセゼテデネヘベペメレヱ'
const KANA_O = 'ぉおこごそぞとどのほぼぽもょよろをォオコゴソゾトドノホボポモョヨロヲ'
const KANA_CLOSED = 'っんッン'

const PUNCT_LONG = /[.!?。！？]/
const PUNCT_SHORT = /[,;:、・—–\-]/
const WHITESPACE = /\s/
const BILABIAL = /[bmp]/i
const KANJI = /[\u4E00-\u9FFF\u3400-\u4DBF]/
const FALLBACK_VOWELS: readonly VowelShape[] = ['a', 'i', 'u', 'e', 'o']

const latinVowel = (ch: string): VowelShape | null => {
  switch (ch.toLowerCase()) {
    case 'a':
      return 'a'
    case 'i':
    case 'y':
      return 'i'
    case 'u':
      return 'u'
    case 'e':
      return 'e'
    case 'o':
      return 'o'
    default:
      return null
  }
}

const kanaVowel = (ch: string, prev: VowelShape): VowelShape | null => {
  if (ch === 'ー') return prev === 'closed' ? 'a' : prev
  if (KANA_CLOSED.includes(ch)) return 'closed'
  if (KANA_A.includes(ch)) return 'a'
  if (KANA_I.includes(ch)) return 'i'
  if (KANA_U.includes(ch)) return 'u'
  if (KANA_E.includes(ch)) return 'e'
  if (KANA_O.includes(ch)) return 'o'
  return null
}

/**
 * Convert a Japanese or English utterance into a character-aligned vowel
 * lip-sync timeline so text reveal and 2.5D mouth shapes stay synchronized.
 */
export function buildLipSyncTimeline(
  text: string,
  baseCharMs = 42,
): LipSyncTimeline {
  const chars = Array.from(text)
  const cues: LipSyncCue[] = []
  let cursorMs = 0
  let prevVowel: VowelShape = 'closed'

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!
    let vowel: VowelShape = 'closed'
    let strength = 1
    let durationMs = baseCharMs

    if (WHITESPACE.test(ch)) {
      vowel = 'closed'
      durationMs = Math.round(baseCharMs * 0.95)
    } else if (PUNCT_LONG.test(ch)) {
      vowel = 'closed'
      durationMs = Math.round(baseCharMs * 2.8)
    } else if (PUNCT_SHORT.test(ch)) {
      vowel = 'closed'
      durationMs = Math.round(baseCharMs * 2.0)
    } else {
      const kv = kanaVowel(ch, prevVowel)
      if (kv !== null) {
        vowel = kv
        durationMs = Math.round(baseCharMs * (kv === 'closed' ? 1.15 : 1.55))
      } else if (KANJI.test(ch)) {
        vowel = FALLBACK_VOWELS[ch.charCodeAt(0) % FALLBACK_VOWELS.length]!
        strength = 0.85
        durationMs = Math.round(baseCharMs * 1.9)
      } else {
        const lv = latinVowel(ch)
        if (lv !== null) {
          vowel = lv
          durationMs = Math.round(baseCharMs * 1.25)
        } else if (BILABIAL.test(ch)) {
          vowel = 'closed'
          durationMs = Math.round(baseCharMs * 0.85)
        } else if (/[a-z]/i.test(ch)) {
          // Coarticulation: anticipate the next vowel at reduced openness.
          let lookahead: VowelShape | null = null
          for (let j = i + 1; j < Math.min(chars.length, i + 3); j++) {
            const next = chars[j]!
            if (WHITESPACE.test(next) || PUNCT_LONG.test(next) || PUNCT_SHORT.test(next)) {
              break
            }
            const nv = latinVowel(next)
            if (nv) {
              lookahead = nv
              break
            }
          }
          if (lookahead) {
            vowel = lookahead
            strength = 0.48
          } else {
            vowel = 'closed'
          }
          durationMs = Math.round(baseCharMs * 0.85)
        } else {
          vowel = 'closed'
          durationMs = Math.round(baseCharMs * 0.8)
        }
      }
    }

    const [baseOpen, baseWide] = VOWEL_TARGETS[vowel]
    const open = vowel === 'closed' ? 0 : Math.min(1, baseOpen * strength)
    const wide = vowel === 'closed' ? 0 : baseWide * strength

    cues.push({
      charIndex: i,
      startMs: cursorMs,
      endMs: cursorMs + durationMs,
      open,
      wide,
      vowel,
    })

    if (vowel !== 'closed') prevVowel = vowel
    cursorMs += durationMs
  }

  return {
    text,
    cues,
    totalMs: cursorMs,
    totalSec: cursorMs / 1000,
  }
}

export function sampleLipSync(
  timeline: LipSyncTimeline,
  elapsedSec: number,
): { open: number; wide: number; active: boolean } {
  const elapsedMs = elapsedSec * 1000
  if (elapsedMs < 0 || elapsedMs >= timeline.totalMs || timeline.cues.length === 0) {
    return { open: 0, wide: 0, active: false }
  }
  // Binary search cue containing elapsedMs
  let lo = 0
  let hi = timeline.cues.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const c = timeline.cues[mid]!
    if (elapsedMs < c.startMs) {
      hi = mid - 1
    } else if (elapsedMs >= c.endMs) {
      lo = mid + 1
    } else {
      // Gentle syllable envelope so consecutive vowels articulate naturally
      const span = Math.max(1, c.endMs - c.startMs)
      const u = (elapsedMs - c.startMs) / span
      const env = c.open > 0 ? 0.65 + 0.35 * Math.sin(u * Math.PI) : 0
      return {
        open: c.open * env,
        wide: c.wide,
        active: c.open > 0.04,
      }
    }
  }
  return { open: 0, wide: 0, active: false }
}
