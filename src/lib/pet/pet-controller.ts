import { pickChibiLine } from './pet-dialogue'
import {
  PET_MOTIONS,
  PET_REACTIONS_COUNT,
  PET_REACTIONS_SRC,
  computeLookDirection,
  getReactionIndex,
  type PetMotionName,
  type PetReactionName,
} from './pet-sprites'

export const PET_STORAGE_KEY = 'asynctos:pet'
export const PET_EVENT_NAME = 'asynctos:pet-change'

export interface PetPersistedState {
  active: boolean
  paused: boolean
  xRatio: number
}

export interface PetSnapshot {
  active: boolean
  paused: boolean
  motion: PetMotionName | 'reaction'
  reaction: PetReactionName | null
  lookDir: number | null
  xRatio: number
  scene: 'day' | 'night'
  reducedMotion: boolean
}

export interface PetControllerAPI {
  getState(): PetSnapshot
  dismiss(options?: { bubble?: string; immediate?: boolean }): void
  setPaused(paused: boolean): void
  togglePause(): void
  playMotion(
    motion: PetMotionName,
    options?: {
      durationMs?: number
      bubble?: string
      lookDir?: number
      hold?: boolean
    },
  ): void
  playReaction(
    reaction: PetReactionName,
    options?: {
      durationMs?: number
      bubble?: string
      hold?: boolean
    },
  ): void
  summon(options?: { bubble?: string; xRatio?: number }): void
  triggerTap(): void
  triggerAngry(bubble?: string): void
  moveToRatio(xRatio: number, options?: { run?: boolean }): void
  stepBy(deltaPx: number): void
  subscribe(listener: (snapshot: PetSnapshot) => void): () => void
}

declare global {
  interface Window {
    __asynctPet?: PetControllerAPI
  }
}

interface PetDomRefs {
  layer: HTMLElement
  actor: HTMLElement
  body: HTMLElement
  hitbox: HTMLElement
  sprite: HTMLElement
  bubble: HTMLElement
  bubbleText: HTMLElement

}

const DEFAULT_X_RATIO = 1
const TAP_WINDOW_MS = 2200
const ANGRY_TAP_THRESHOLD = 4
const DRAG_THRESHOLD_PX = 6

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function readScene(): 'day' | 'night' {
  return document.documentElement.dataset.scene === 'night' ? 'night' : 'day'
}

function readPersistedState(): PetPersistedState {
  try {
    const raw = localStorage.getItem(PET_STORAGE_KEY)
    if (!raw) {
      return { active: false, paused: false, xRatio: DEFAULT_X_RATIO }
    }
    const parsed = JSON.parse(raw) as Partial<PetPersistedState> & { dockVersion?: number }
    const ratio =
      parsed.dockVersion === 1 && typeof parsed.xRatio === 'number' && Number.isFinite(parsed.xRatio)
        ? clamp(parsed.xRatio, 0, 1)
        : DEFAULT_X_RATIO
    return {
      active: parsed.active === true,
      paused: parsed.paused === true,
      xRatio: ratio,
    }
  } catch {
    return { active: false, paused: false, xRatio: DEFAULT_X_RATIO }
  }
}

function writePersistedState(state: PetPersistedState): void {
  try {
    localStorage.setItem(
      PET_STORAGE_KEY,
      JSON.stringify({
        dockVersion: 1,
        active: state.active,
        paused: state.paused,
        xRatio: Number(clamp(state.xRatio, 0, 1).toFixed(4)),
      }),
    )
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function initDesktopPet(refs: PetDomRefs): PetControllerAPI {
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

  let active = false
  let paused = false
  let manualPauseOverride: boolean | null = null
  let xRatio = DEFAULT_X_RATIO
  let currentX = 0
  let entranceTarget: number | null = null
  let liftY = 0
  let tiltDeg = 0

  let motion: PetMotionName | 'reaction' = 'idle'
  let reaction: PetReactionName | null = null
  let lookDir: number | null = null
  let holdLock = false
  let dismissing = false

  let activeListenersBound = false
  let sceneObserver: MutationObserver | null = null

  // Timers & animation handles (ALL strictly null when inactive)
  let moveRafId: number | null = null
  let fallRafId: number | null = null
  let motionRevertTimer: number | null = null
  let lookResetTimer: number | null = null
  let idleMotionTimer: number | null = null
  let bubbleTimer: number | null = null
  let effectTimer: number | null = null
  let dismissTimer: number | null = null
  let dismissFadeTimer: number | null = null
  let lastPointerMoveMs = 0

  // Dragging & tap tracking
  let dragging = false
  let pointerDown = false
  let activePointerId: number | null = null
  let dragStartClientX = 0
  let dragStartClientY = 0
  let dragStartX = 0
  let dragStartLiftY = 0
  let lastDragClientX = 0
  let tapTimestamps: number[] = []

  const subscribers = new Set<(snapshot: PetSnapshot) => void>()

  const getSpriteSize = (): { w: number; h: number } => {
    const rect = refs.sprite.getBoundingClientRect()
    if (rect.width >= 40 && rect.height >= 50) {
      return { w: rect.width, h: rect.height }
    }
    if (window.innerWidth <= 360) return { w: 60, h: 75 }
    if (window.innerWidth <= 760) return { w: 68, h: 85 }
    return { w: 80, h: 100 }
  }

  const getHorizontalBounds = (): { minX: number; maxX: number } => {
    const margin = window.innerWidth <= 760 ? 8 : 14
    const { w } = getSpriteSize()
    const maxX = Math.max(margin, window.innerWidth - w - margin)
    return { minX: margin, maxX }
  }

  const ratioToX = (ratio: number): number => {
    const { minX, maxX } = getHorizontalBounds()
    return minX + clamp(ratio, 0, 1) * (maxX - minX)
  }

  const xToRatio = (x: number): number => {
    const { minX, maxX } = getHorizontalBounds()
    if (maxX <= minX) return 0.5
    return clamp((x - minX) / (maxX - minX), 0, 1)
  }

  const getMaxLiftPx = (): number => {
    const headerRect = document.querySelector('header')?.getBoundingClientRect()
    const headerBottom = headerRect ? headerRect.bottom : 54
    const actorRect = refs.actor.getBoundingClientRect()
    const groundBottomY = actorRect.height > 0 ? actorRect.bottom - liftY : window.innerHeight - 44
    const { h } = getSpriteSize()
    return Math.max(48, Math.round(groundBottomY - headerBottom - h - 12))
  }

  const isNight = (): boolean => readScene() === 'night'

  const getSnapshot = (): PetSnapshot => ({
    active: active && !dismissing,
    paused,
    motion,
    reaction,
    lookDir,
    xRatio,
    scene: readScene(),
    reducedMotion: reducedMotionQuery.matches,
  })

  const notify = () => {
    const snap = getSnapshot()
    for (const fn of subscribers) {
      try {
        fn(snap)
      } catch {
        // Ignore subscriber errors.
      }
    }
    window.dispatchEvent(new CustomEvent<PetSnapshot>(PET_EVENT_NAME, { detail: snap }))
  }

  const persist = () => {
    writePersistedState({ active, paused, xRatio })
  }

  const updatePauseUi = () => {
    refs.actor.dataset.petPaused = String(paused)
  }

  const applyTransform = () => {
    refs.actor.style.transform = `translate3d(${Math.round(currentX)}px, ${Math.round(liftY)}px, 0)`
    refs.body.style.transform = tiltDeg !== 0 ? `rotate(${tiltDeg.toFixed(1)}deg)` : ''
    const align =
      xRatio < 0.26 ? 'left' : xRatio > 0.74 ? 'right' : 'center'
    refs.actor.dataset.bubbleAlign = align
  }

  const clearEffectClasses = () => {
    if (effectTimer !== null) {
      window.clearTimeout(effectTimer)
      effectTimer = null
    }
    delete refs.actor.dataset.petEffect
  }

  const triggerEffect = (effect: 'hop' | 'shake' | 'land', durationMs: number) => {
    clearEffectClasses()
    if (paused || reducedMotionQuery.matches) return
    refs.actor.dataset.petEffect = effect
    effectTimer = window.setTimeout(() => {
      effectTimer = null
      delete refs.actor.dataset.petEffect
    }, durationMs)
  }

  const hideBubble = () => {
    if (bubbleTimer !== null) {
      window.clearTimeout(bubbleTimer)
      bubbleTimer = null
    }
    refs.bubble.hidden = true
  }

  const showBubble = (text: string, durationMs = 3000) => {
    if (!active) return
    if (bubbleTimer !== null) {
      window.clearTimeout(bubbleTimer)
      bubbleTimer = null
    }
    refs.bubbleText.textContent = text
    refs.bubble.hidden = false
    bubbleTimer = window.setTimeout(() => {
      bubbleTimer = null
      refs.bubble.hidden = true
    }, durationMs)
  }

  const clampCurrentX = () => {
    const { minX, maxX } = getHorizontalBounds()
    if (currentX < minX || currentX > maxX) {
      currentX = clamp(currentX, minX, maxX)
      xRatio = xToRatio(currentX)
      applyTransform()
    }
  }

  const cancelMoveRaf = (shouldClamp = true) => {
    if (moveRafId !== null) {
      window.cancelAnimationFrame(moveRafId)
      moveRafId = null
      // Taps or another command during entrance must land at the saved position.
      if (entranceTarget !== null && shouldClamp && !dragging) {
        xRatio = entranceTarget
        currentX = ratioToX(xRatio)
        applyTransform()
      } else if (shouldClamp) clampCurrentX()
      entranceTarget = null
    }
  }

  const cancelFallRaf = () => {
    if (fallRafId !== null) {
      window.cancelAnimationFrame(fallRafId)
      fallRafId = null
    }
  }

  const clearMotionRevertTimer = () => {
    if (motionRevertTimer !== null) {
      window.clearTimeout(motionRevertTimer)
      motionRevertTimer = null
    }
  }

  const clearLookResetTimer = () => {
    if (lookResetTimer !== null) {
      window.clearTimeout(lookResetTimer)
      lookResetTimer = null
    }
  }

  const clearIdleMotionTimer = () => {
    if (idleMotionTimer !== null) {
      window.clearTimeout(idleMotionTimer)
      idleMotionTimer = null
    }
  }

  const clearDismissTimers = () => {
    if (dismissTimer !== null) {
      window.clearTimeout(dismissTimer)
      dismissTimer = null
    }
    if (dismissFadeTimer !== null) {
      window.clearTimeout(dismissFadeTimer)
      dismissFadeTimer = null
    }
  }

  const stopAllTimers = () => {
    cancelMoveRaf()
    cancelFallRaf()
    clearMotionRevertTimer()
    clearLookResetTimer()
    clearIdleMotionTimer()
    clearDismissTimers()
    hideBubble()
    clearEffectClasses()
  }

  const applySpriteMotion = (nextMotion: PetMotionName, frameIndex = 0) => {
    if (!active) return
    const spec = PET_MOTIONS[nextMotion]
    motion = nextMotion
    reaction = null
    lookDir = nextMotion === 'look' ? ((frameIndex % 16) + 16) % 16 : null

    refs.sprite.style.backgroundImage = `url("${spec.src}")`
    refs.sprite.style.setProperty('--pet-frames', String(spec.frames))
    refs.sprite.style.setProperty('--pet-frame', String(lookDir ?? frameIndex))

    const animate = spec.fps > 0
    if (animate) {
      refs.sprite.style.setProperty('--pet-dur', `${(spec.frames / spec.fps).toFixed(4)}s`)
      refs.actor.dataset.petAnimating = 'true'
    } else {
      refs.sprite.style.removeProperty('--pet-dur')
      refs.actor.dataset.petAnimating = 'false'
    }

    refs.actor.dataset.petMotion = nextMotion
    delete refs.actor.dataset.petReaction
    if (lookDir !== null) {
      refs.actor.dataset.petLookDir = String(lookDir)
    } else {
      delete refs.actor.dataset.petLookDir
    }
    notify()
  }

  const applySpriteReaction = (nextReaction: PetReactionName) => {
    if (!active) return
    const idx = Math.max(0, getReactionIndex(nextReaction))
    motion = 'reaction'
    reaction = nextReaction
    lookDir = null

    refs.sprite.style.backgroundImage = `url("${PET_REACTIONS_SRC}")`
    refs.sprite.style.setProperty('--pet-frames', String(PET_REACTIONS_COUNT))
    refs.sprite.style.setProperty('--pet-frame', String(idx))
    refs.sprite.style.removeProperty('--pet-dur')
    refs.actor.dataset.petAnimating = 'false'
    refs.actor.dataset.petMotion = 'reaction'
    refs.actor.dataset.petReaction = nextReaction
    delete refs.actor.dataset.petLookDir
    notify()
  }

  const scheduleIdleMotion = () => {
    clearIdleMotionTimer()
    if (!active || paused || reducedMotionQuery.matches || document.hidden || dragging) {
      return
    }
    const night = isNight()
    const baseDelay = night ? 18000 : 9500
    const jitter = night ? 10000 : 6000
    const delay = baseDelay + Math.round(Math.random() * jitter)

    idleMotionTimer = window.setTimeout(() => {
      idleMotionTimer = null
      if (!active || paused || reducedMotionQuery.matches || document.hidden || dragging) {
        return
      }
      if (holdLock || moveRafId !== null || fallRafId !== null) {
        scheduleIdleMotion()
        return
      }
      // Don't interrupt active cursor tracking if pointer moved very recently
      if (motion === 'look' && performance.now() - lastPointerMoveMs < 2400) {
        scheduleIdleMotion()
        return
      }

      const roll = Math.random()
      if (night) {
        if (roll < 0.45) {
          playTemporaryMotion('waiting', 3400)
          return
        }
        if (roll < 0.72) {
          playTemporaryMotion('review', 3200)
          return
        }
        if (roll < 0.88) {
          playTemporaryMotion('running', 2400)
          return
        }
        scheduleIdleMotion()
      } else {
        if (roll < 0.58) {
          playTemporaryMotion('waiting', 3200)
          return
        }
        if (roll < 0.74) {
          playTemporaryMotion('review', 3000)
          return
        }
        if (roll < 0.88) {
          playTemporaryMotion('running', 2200)
          return
        }
        scheduleIdleMotion()
      }
    }, delay)
  }

  const playTemporaryMotion = (
    nextMotion: PetMotionName,
    durationMs: number,
    bubble?: string,
  ) => {
    clearMotionRevertTimer()
    clearLookResetTimer()
    holdLock = false
    applySpriteMotion(nextMotion)
    if (bubble) showBubble(bubble, Math.max(durationMs, 2400))
    if (!paused) {
      motionRevertTimer = window.setTimeout(() => {
        motionRevertTimer = null
        if (!active || dragging) return
        applySpriteMotion('idle')
        scheduleIdleMotion()
      }, durationMs)
    }
  }

  const runToRatio = (
    targetRatio: number,
    speedPxPerSec: number,
    onArrive?: () => void,
    startXOverride?: number,
  ) => {
    cancelMoveRaf(false)
    clearMotionRevertTimer()
    clearLookResetTimer()
    clearIdleMotionTimer()

    const targetRatioClamped = clamp(targetRatio, 0, 1)
    const targetX = ratioToX(targetRatioClamped)
    entranceTarget = startXOverride === undefined ? null : targetRatioClamped

    if (typeof startXOverride === 'number') {
      currentX = startXOverride
      applyTransform()
    }

    if (paused || reducedMotionQuery.matches || Math.abs(targetX - currentX) < 3) {
      entranceTarget = null
      currentX = targetX
      xRatio = targetRatioClamped
      applyTransform()
      persist()
      onArrive?.()
      return
    }

    const dirMotion: PetMotionName =
      targetX >= currentX ? 'running-right' : 'running-left'
    applySpriteMotion(dirMotion)

    let lastTs = performance.now()
    const step = (ts: number) => {
      if (!active || paused || dragging) {
        moveRafId = null
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts

      const remaining = targetX - currentX
      const delta = speedPxPerSec * dt
      if (Math.abs(remaining) <= delta) {
        entranceTarget = null
        currentX = targetX
        xRatio = targetRatioClamped
        applyTransform()
        persist()
        moveRafId = null
        onArrive?.()
        return
      }
      currentX += Math.sign(remaining) * delta
      xRatio = xToRatio(currentX)
      applyTransform()
      moveRafId = window.requestAnimationFrame(step)
    }

    moveRafId = window.requestAnimationFrame(step)
  }

  const dropToGround = (droppedHeightPx: number) => {
    cancelFallRaf()
    if (liftY >= -1 || paused || reducedMotionQuery.matches) {
      liftY = 0
      tiltDeg = 0
      applyTransform()
      applySpriteMotion('idle')
      scheduleIdleMotion()
      return
    }

    let velocity = 140
    const gravity = 2400
    let lastTs = performance.now()

    const step = (ts: number) => {
      if (!active || dragging) {
        fallRafId = null
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts
      velocity += gravity * dt
      liftY = Math.min(0, liftY + velocity * dt)
      applyTransform()

      if (liftY >= 0) {
        liftY = 0
        tiltDeg = 0
        applyTransform()
        fallRafId = null
        triggerEffect('land', 260)
        if (droppedHeightPx > 36) {
          applySpriteReaction('smile')
          showBubble(pickChibiLine('land'), 1800)
          motionRevertTimer = window.setTimeout(() => {
            motionRevertTimer = null
            if (!active || dragging) return
            applySpriteMotion('idle')
            scheduleIdleMotion()
          }, 900)
        } else {
          applySpriteMotion('idle')
          scheduleIdleMotion()
        }
        return
      }

      fallRafId = window.requestAnimationFrame(step)
    }

    fallRafId = window.requestAnimationFrame(step)
  }

  // Global mouse/pointer eye tracking (bound ONLY when pet is active!)
  const handleWindowPointerMove = (e: PointerEvent) => {
    if (!active || dismissing || paused || dragging || document.hidden) return
    if (e.pointerType === 'touch') return
    if (moveRafId !== null || fallRafId !== null) return
    if (holdLock || motionRevertTimer !== null) return
    if (motion !== 'idle' && motion !== 'look') return

    const rect = refs.sprite.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const headX = rect.left + rect.width * 0.5
    const headY = rect.top + rect.height * 0.36
    const dx = e.clientX - headX
    const dy = e.clientY - headY
    const dist = Math.hypot(dx, dy)
    if (dist < 18 || dist > 520) return

    lastPointerMoveMs = performance.now()
    const nextDir = computeLookDirection(dx, dy)
    if (motion !== 'look' || lookDir !== nextDir) {
      applySpriteMotion('look', nextDir)
    }

    clearLookResetTimer()
    lookResetTimer = window.setTimeout(() => {
      lookResetTimer = null
      if (!active || dragging || holdLock || motionRevertTimer !== null) return
      if (motion === 'look') {
        applySpriteMotion('idle')
      }
    }, 2200)
  }

  const handleWindowResize = () => {
    if (!active) return
    if (entranceTarget !== null) cancelMoveRaf()
    currentX = ratioToX(xRatio)
    liftY = clamp(liftY, -getMaxLiftPx(), 0)
    applyTransform()
  }

  const handleVisibilityChange = () => {
    if (!active) return
    if (document.hidden) {
      cancelMoveRaf()
      cancelFallRaf()
      clearIdleMotionTimer()
      clearLookResetTimer()
    } else if (!paused) {
      if (liftY < 0) {
        liftY = 0
        applyTransform()
      }
      if (!holdLock && motionRevertTimer === null) {
        applySpriteMotion('idle')
      }
      scheduleIdleMotion()
    }
  }

  const bindActiveListeners = () => {
    if (activeListenersBound) return
    activeListenersBound = true
    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true })
    window.addEventListener('resize', handleWindowResize, { passive: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)
    sceneObserver = new MutationObserver(() => {
      if (!active) return
      refs.actor.dataset.petScene = readScene()
      notify()
      scheduleIdleMotion()
    })
    sceneObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-scene'],
    })
  }

  const unbindActiveListeners = () => {
    if (!activeListenersBound) return
    activeListenersBound = false
    window.removeEventListener('pointermove', handleWindowPointerMove)
    window.removeEventListener('resize', handleWindowResize)
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    if (sceneObserver) {
      sceneObserver.disconnect()
      sceneObserver = null
    }
  }

  const triggerAngry = (customBubble?: string) => {
    if (!active) return
    cancelMoveRaf()
    cancelFallRaf()
    clearMotionRevertTimer()
    clearLookResetTimer()
    clearIdleMotionTimer()
    holdLock = false

    applySpriteReaction('angry')
    triggerEffect('shake', 420)
    showBubble(customBubble ?? pickChibiLine('angry'), 2500)
    if (!paused) {
      motionRevertTimer = window.setTimeout(() => {
        motionRevertTimer = null
        if (!active || dragging) return
        applySpriteMotion('idle')
        scheduleIdleMotion()
      }, 2400)
    }
  }

  const triggerTap = () => {
    if (!active) return
    const now = performance.now()
    tapTimestamps = tapTimestamps.filter((t) => now - t < TAP_WINDOW_MS)
    tapTimestamps.push(now)

    if (tapTimestamps.length >= ANGRY_TAP_THRESHOLD) {
      tapTimestamps = []
      triggerAngry()
      return
    }

    cancelMoveRaf()
    cancelFallRaf()
    clearMotionRevertTimer()
    clearLookResetTimer()
    clearIdleMotionTimer()
    holdLock = false

    applySpriteMotion('jumping', 0)
    triggerEffect('hop', 520)
    showBubble(pickChibiLine('tap'), 1700)

    if (!paused) {
      motionRevertTimer = window.setTimeout(() => {
        motionRevertTimer = null
        if (!active || dragging) return
        applySpriteMotion('idle')
        scheduleIdleMotion()
      }, 540)
    }
  }

  const activateInternal = (opts: {
    runIn: boolean
    announce?: string
    targetRatio?: number
    savedPaused?: boolean
  }) => {
    const wasActive = active
    active = true
    holdLock = false

    if (typeof opts.targetRatio === 'number') {
      xRatio = clamp(opts.targetRatio, 0, 1)
    }

    if (typeof opts.savedPaused === 'boolean') {
      paused = reducedMotionQuery.matches && manualPauseOverride !== false ? true : opts.savedPaused
    } else if (reducedMotionQuery.matches && manualPauseOverride !== false) {
      paused = true
    }

    refs.layer.hidden = false
    refs.layer.dataset.petActive = 'true'
    refs.actor.dataset.petScene = readScene()
    updatePauseUi()
    bindActiveListeners()

    const targetX = ratioToX(xRatio)
    liftY = 0
    tiltDeg = 0

    if (opts.runIn && !paused && !reducedMotionQuery.matches) {
      const { w } = getSpriteSize()
      const fromRight = xRatio >= 0.45
      const startX = fromRight ? window.innerWidth - 16 : -w + 16
      currentX = startX
      applyTransform()
      persist()
      runToRatio(
        xRatio,
        isNight() ? 185 : 260,
        () => {
          if (!active) return
          playTemporaryMotion('waving', 1350, opts.announce)
        },
        startX,
      )
      return
    }

    currentX = targetX
    applyTransform()
    if (!wasActive || opts.announce) {
      if (paused || reducedMotionQuery.matches) {
        applySpriteReaction('waving')
        if (opts.announce) showBubble(opts.announce, 2600)
      } else if (opts.announce) {
        playTemporaryMotion('waving', 1350, opts.announce)
      } else {
        applySpriteMotion('idle')
        scheduleIdleMotion()
      }
    } else {
      applySpriteMotion('idle')
      scheduleIdleMotion()
    }
    persist()
  }

  const dismissInternal = (saveToStorage: boolean) => {
    active = false
    dismissing = false
    dragging = false
    pointerDown = false
    activePointerId = null
    holdLock = false
    tapTimestamps = []
    liftY = 0
    tiltDeg = 0

    stopAllTimers()
    unbindActiveListeners()

    // Release sprite image URL so zero image work remains when dismissed
    refs.sprite.style.backgroundImage = ''
    refs.sprite.style.removeProperty('--pet-frames')
    refs.sprite.style.removeProperty('--pet-frame')
    refs.sprite.style.removeProperty('--pet-dur')
    delete refs.actor.dataset.petLeaving
    refs.actor.dataset.petAnimating = 'false'
    refs.actor.dataset.petDragging = 'false'
    refs.layer.dataset.petActive = 'false'
    refs.layer.hidden = true

    if (saveToStorage) persist()
    notify()
  }

  const syncFromStorage = () => {
    const saved = readPersistedState()
    xRatio = saved.xRatio

    if (!saved.active) {
      if (active) {
        dismissInternal(false)
      } else {
        notify()
      }
      return
    }

    const nextPaused = reducedMotionQuery.matches ? true : saved.paused
    if (!active) {
      paused = nextPaused
      activateInternal({
        runIn: false,
        targetRatio: saved.xRatio,
        savedPaused: nextPaused,
      })
    } else {
      paused = nextPaused
      currentX = ratioToX(xRatio)
      liftY = 0
      tiltDeg = 0
      applyTransform()
      updatePauseUi()
      if (paused) {
        cancelMoveRaf()
        clearIdleMotionTimer()
      } else if (!holdLock) {
        if (motion === 'idle') applySpriteMotion('idle')
        scheduleIdleMotion()
      }
      notify()
    }
  }

  // Pointer interactions on chibi hitbox (tap vs drag)
  refs.hitbox.addEventListener('pointerdown', (e: PointerEvent) => {
    if (!active || dismissing) return
    if (e.pointerType === 'mouse' && e.button !== 0) return

    if (e.pointerType === 'touch') refs.hitbox.focus({ preventScroll: true })
    pointerDown = true
    dragging = false
    activePointerId = e.pointerId
    dragStartClientX = e.clientX
    dragStartClientY = e.clientY
    lastDragClientX = e.clientX
    dragStartX = currentX
    dragStartLiftY = liftY

    try {
      refs.hitbox.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic pointer events without active capture.
    }
  })

  refs.hitbox.addEventListener('pointermove', (e: PointerEvent) => {
    if (!active || !pointerDown || e.pointerId !== activePointerId) return

    const dx = e.clientX - dragStartClientX
    const dy = e.clientY - dragStartClientY

    if (!dragging && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      dragging = true
      holdLock = false
      cancelMoveRaf()
      cancelFallRaf()
      clearMotionRevertTimer()
      clearLookResetTimer()
      clearIdleMotionTimer()
      clearEffectClasses()
      refs.actor.dataset.petDragging = 'true'
      applySpriteReaction('surprised')
      showBubble(pickChibiLine('lift'), 1500)
    }

    if (dragging) {
      const { minX, maxX } = getHorizontalBounds()
      currentX = clamp(dragStartX + dx, minX, maxX)
      xRatio = xToRatio(currentX)
      const maxLift = getMaxLiftPx()
      liftY = clamp(dragStartLiftY + dy, -maxLift, 0)
      const vx = e.clientX - lastDragClientX
      lastDragClientX = e.clientX
      tiltDeg = clamp(vx * 0.45, -10, 10)
      applyTransform()
    }
  })

  const finishPointer = (e: PointerEvent, cancelled: boolean) => {
    if (!pointerDown || e.pointerId !== activePointerId) return
    pointerDown = false
    activePointerId = null
    try {
      if (refs.hitbox.hasPointerCapture(e.pointerId)) {
        refs.hitbox.releasePointerCapture(e.pointerId)
      }
    } catch {
      // Ignore capture errors.
    }

    if (dragging) {
      dragging = false
      refs.actor.dataset.petDragging = 'false'
      tiltDeg = 0
      const droppedHeight = Math.abs(liftY)
      persist()
      dropToGround(droppedHeight)
    } else if (!cancelled) {
      triggerTap()
    }
  }

  refs.hitbox.addEventListener('pointerup', (e: PointerEvent) => finishPointer(e, false))
  refs.hitbox.addEventListener('pointercancel', (e: PointerEvent) => finishPointer(e, true))

  // Keyboard support on hitbox
  refs.hitbox.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!active || dismissing) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      triggerTap()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      api.stepBy(e.shiftKey ? -72 : -32)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      api.stepBy(e.shiftKey ? 72 : 32)
    } else if (e.key.toLowerCase() === 'p') {
      e.preventDefault()
      api.togglePause()
    }
  })

  // BFCache, cross-tab storage, and OS reduced-motion listeners
  window.addEventListener('pagehide', (e: PageTransitionEvent) => {
    if (dismissing) {
      dismissInternal(false)
      return
    }
    if (e.persisted && active) {
      stopAllTimers()
    }
  })

  window.addEventListener('pageshow', (e: PageTransitionEvent) => {
    if (e.persisted) {
      syncFromStorage()
    }
  })

  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === PET_STORAGE_KEY) {
      syncFromStorage()
    }
  })

  reducedMotionQuery.addEventListener('change', () => {
    if (!active) {
      notify()
      return
    }
    if (reducedMotionQuery.matches) {
      manualPauseOverride = null
      api.setPaused(true)
    } else {
      notify()
    }
  })

  const api: PetControllerAPI = {
    getState: getSnapshot,

    dismiss(options) {
      if (!active) {
        if (options?.immediate) dismissInternal(true)
        return
      }
      if (options?.immediate) {
        dismissInternal(true)
        return
      }
      if (dismissing) return

      dismissing = true
      holdLock = true
      dragging = false
      pointerDown = false
      activePointerId = null
      tapTimestamps = []
      liftY = 0
      tiltDeg = 0

      cancelMoveRaf(true)
      cancelFallRaf()
      clearMotionRevertTimer()
      clearLookResetTimer()
      clearIdleMotionTimer()
      clearEffectClasses()
      refs.actor.dataset.petDragging = 'false'
      applyTransform()

      // Persist inactive immediately so reload/navigation during farewell won't re-summon her
      writePersistedState({ active: false, paused, xRatio })

      const byeText = options?.bubble ?? pickChibiLine('bye')
      if (paused || reducedMotionQuery.matches) {
        applySpriteReaction('waving')
        showBubble(byeText, 1100)
        dismissTimer = window.setTimeout(() => {
          dismissTimer = null
          dismissInternal(true)
        }, 1050)
        return
      }

      applySpriteMotion('waving')
      showBubble(byeText, 1550)
      dismissTimer = window.setTimeout(() => {
        dismissTimer = null
        if (!active || !dismissing) return
        refs.actor.dataset.petLeaving = 'true'
        dismissFadeTimer = window.setTimeout(() => {
          dismissFadeTimer = null
          dismissInternal(true)
        }, 260)
      }, 1150)
    },

    setPaused(nextPaused: boolean) {
      paused = nextPaused
      manualPauseOverride = nextPaused
      if (!active) {
        persist()
        notify()
        return
      }
      updatePauseUi()
      if (paused) {
        cancelMoveRaf()
        cancelFallRaf()
        clearIdleMotionTimer()
        clearLookResetTimer()
        clearEffectClasses()
        if (liftY < 0) {
          liftY = 0
          tiltDeg = 0
          applyTransform()
        }
      } else {
        scheduleIdleMotion()
      }
      persist()
      notify()
    },

    togglePause() {
      api.setPaused(!paused)
    },

    playMotion(nextMotion, options) {
      if (!active) return
      cancelMoveRaf()
      cancelFallRaf()
      clearMotionRevertTimer()
      clearLookResetTimer()
      clearIdleMotionTimer()

      const frameIdx = nextMotion === 'look' ? (options?.lookDir ?? 0) : 0
      holdLock = options?.hold ?? (nextMotion === 'look')
      applySpriteMotion(nextMotion, frameIdx)

      if (nextMotion === 'jumping') {
        triggerEffect('hop', 520)
      }
      if (options?.bubble) {
        showBubble(options.bubble, Math.max(options.durationMs ?? 2400, 2200))
      }

      if (!holdLock && typeof options?.durationMs === 'number' && options.durationMs > 0 && !paused) {
        motionRevertTimer = window.setTimeout(() => {
          motionRevertTimer = null
          if (!active || dragging) return
          applySpriteMotion('idle')
          scheduleIdleMotion()
        }, options.durationMs)
      }
    },

    playReaction(nextReaction, options) {
      if (!active) return
      cancelMoveRaf()
      cancelFallRaf()
      clearMotionRevertTimer()
      clearLookResetTimer()
      clearIdleMotionTimer()

      holdLock = options?.hold ?? false
      applySpriteReaction(nextReaction)

      if (nextReaction === 'angry') {
        triggerEffect('shake', 420)
      }
      if (options?.bubble) {
        showBubble(options.bubble, Math.max(options.durationMs ?? 2400, 2200))
      }

      if (!holdLock && typeof options?.durationMs === 'number' && options.durationMs > 0 && !paused) {
        motionRevertTimer = window.setTimeout(() => {
          motionRevertTimer = null
          if (!active || dragging) return
          applySpriteMotion('idle')
          scheduleIdleMotion()
        }, options.durationMs)
      }
    },

    summon(options) {
      const targetRatio =
        typeof options?.xRatio === 'number'
          ? clamp(options.xRatio, 0, 1)
          : active
            ? xRatio
            : DEFAULT_X_RATIO
      const announce = options?.bubble

      if (active && dismissing) {
        clearDismissTimers()
        dismissing = false
        holdLock = false
        delete refs.actor.dataset.petLeaving
        if (typeof options?.xRatio === 'number') {
          xRatio = targetRatio
          currentX = ratioToX(xRatio)
          applyTransform()
        }
        persist()
        if (paused || reducedMotionQuery.matches) {
          applySpriteReaction('waving')
          if (announce) showBubble(announce, 2600)
        } else {
          playTemporaryMotion('waving', 1400, announce)
        }
        return
      }

      if (!active) {
        paused = reducedMotionQuery.matches ? true : false
        manualPauseOverride = null
        activateInternal({
          runIn: true,
          announce,
          targetRatio,
          savedPaused: paused,
        })
        return
      }

      // A repeated summon acknowledges the command without restarting the entrance.
      if (moveRafId !== null || dragging || fallRafId !== null) return
      if (paused || reducedMotionQuery.matches) {
        applySpriteReaction('waving')
        if (announce) showBubble(announce, 2600)
      } else {
        playTemporaryMotion('waving', 1400, announce)
      }
    },

    triggerTap,
    triggerAngry,

    moveToRatio(nextRatio: number, options) {
      if (!active) return
      holdLock = false
      const target = clamp(nextRatio, 0, 1)
      if (options?.run === false || paused || reducedMotionQuery.matches) {
        cancelMoveRaf()
        xRatio = target
        currentX = ratioToX(target)
        applyTransform()
        persist()
        notify()
        return
      }
      runToRatio(target, isNight() ? 95 : 135, () => {
        if (!active) return
        applySpriteMotion('idle')
        scheduleIdleMotion()
      })
    },

    stepBy(deltaPx: number) {
      if (!active) return
      holdLock = false
      cancelMoveRaf()
      const { minX, maxX } = getHorizontalBounds()
      const nextX = clamp(currentX + deltaPx, minX, maxX)
      const dirMotion: PetMotionName =
        deltaPx >= 0 ? 'running-right' : 'running-left'
      currentX = nextX
      xRatio = xToRatio(nextX)
      applyTransform()
      persist()
      if (!paused && !reducedMotionQuery.matches) {
        playTemporaryMotion(dirMotion, 360)
      } else {
        notify()
      }
    },

    subscribe(listener) {
      subscribers.add(listener)
      return () => {
        subscribers.delete(listener)
      }
    },
  }

  // Expose singleton API
  window.__asynctPet = api

  // Initial sync: strictly stays OFF with zero images & zero timers if not saved as active
  const initial = readPersistedState()
  xRatio = initial.xRatio
  if (initial.active) {
    activateInternal({
      runIn: false,
      targetRatio: initial.xRatio,
      savedPaused: initial.paused,
    })
  }

  window.dispatchEvent(new CustomEvent('asynctos:pet-ready', { detail: api }))
  return api
}
