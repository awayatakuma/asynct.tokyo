import {
  PET_MOTIONS,
  PET_REACTIONS_COUNT,
  PET_REACTIONS_SRC,
  computeLookDirection,
  getReactionIndex,
  type PetMotionName,
  type PetReactionName,
} from '../pet/pet-sprites'

export interface StudioChibiOptions {
  stage: HTMLElement
  sprite: HTMLElement
  getAnchor: () => DOMRect
  onStateChange?: (state: {
    active: boolean
    paused: boolean
    label: string
  }) => void
}

export interface StudioChibiController {
  setActive: (active: boolean) => void
  isActive: () => boolean
  isPaused: () => boolean
  setPaused: (paused: boolean) => void
  togglePause: () => void
  look: (direction: number) => void
  playMotion: (motion: PetMotionName, durationMs?: number) => void
  playReaction: (reaction: PetReactionName, durationMs?: number) => void
  getLabel: () => string
  destroy: () => void
}

const LOOK_THROTTLE_MS = 64
const LOOK_RESET_MS = 1100

/**
 * Self-contained in-frame Chibi avatar controller for ChibiStudio.astro.
 * Completely independent of the resident taskbar pet (no localStorage, no window.__asynctPet).
 */
export function createStudioChibiController(
  options: StudioChibiOptions,
): StudioChibiController {
  const { stage, sprite, getAnchor, onStateChange } = options
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  let active = false
  let paused = reducedMotion.matches
  let manualPause: boolean | null = null
  let destroyed = false

  let currentMotion: PetMotionName | 'reaction' = 'idle'
  let currentReaction: PetReactionName | null = null
  let currentLabel = 'idle'

  let revertTimer: number | null = null
  let lookTimer: number | null = null
  let effectTimer: number | null = null
  let lastPointerMs = 0
  let listenersBound = false

  const clearTimers = () => {
    if (revertTimer !== null) {
      window.clearTimeout(revertTimer)
      revertTimer = null
    }
    if (lookTimer !== null) {
      window.clearTimeout(lookTimer)
      lookTimer = null
    }
    if (effectTimer !== null) {
      window.clearTimeout(effectTimer)
      effectTimer = null
    }
  }

  const notify = () => {
    onStateChange?.({ active, paused, label: currentLabel })
  }

  const syncDomPaused = () => {
    const effectivelyPaused =
      paused || document.visibilityState !== 'visible' || !active
    stage.dataset.chibiPaused = effectivelyPaused ? 'true' : 'false'
  }

  const triggerEffect = (effect: 'hop' | 'shake') => {
    if (paused || reducedMotion.matches || !active) return
    if (effectTimer !== null) {
      window.clearTimeout(effectTimer)
      effectTimer = null
    }
    stage.dataset.chibiEffect = effect
    effectTimer = window.setTimeout(() => {
      effectTimer = null
      delete stage.dataset.chibiEffect
    }, 460)
  }

  const applyMotionVisual = (motion: PetMotionName, staticFrame = 0) => {
    const spec = PET_MOTIONS[motion]
    currentMotion = motion
    currentReaction = null
    currentLabel = motion

    sprite.style.backgroundImage = `url("${spec.src}")`
    sprite.style.setProperty('--chibi-frames', String(spec.frames))
    sprite.style.setProperty('--chibi-frame', String(staticFrame))

    const animate = spec.fps > 0 && spec.frames > 1
    if (animate) {
      const dur = spec.frames / spec.fps
      sprite.style.setProperty('--chibi-dur', `${dur.toFixed(3)}s`)
      stage.dataset.chibiAnimating = 'true'
    } else {
      stage.dataset.chibiAnimating = 'false'
    }
    syncDomPaused()
    notify()
  }

  const applyReactionVisual = (reaction: PetReactionName) => {
    const idx = Math.max(0, getReactionIndex(reaction))
    currentMotion = 'reaction'
    currentReaction = reaction
    currentLabel = reaction

    sprite.style.backgroundImage = `url("${PET_REACTIONS_SRC}")`
    sprite.style.setProperty('--chibi-frames', String(PET_REACTIONS_COUNT))
    sprite.style.setProperty('--chibi-frame', String(idx))
    stage.dataset.chibiAnimating = 'false'
    syncDomPaused()
    notify()
  }

  const scheduleRevert = (durationMs: number) => {
    if (revertTimer !== null) {
      window.clearTimeout(revertTimer)
      revertTimer = null
    }
    if (paused || !active) return
    revertTimer = window.setTimeout(() => {
      revertTimer = null
      if (!active || destroyed) return
      applyMotionVisual('idle')
    }, durationMs)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!active || paused || destroyed || e.pointerType !== 'mouse') return
    if (currentMotion !== 'idle' && currentMotion !== 'look') return
    const now = performance.now()
    if (now - lastPointerMs < LOOK_THROTTLE_MS) return
    lastPointerMs = now

    const rect = getAnchor()
    if (rect.width <= 0 || rect.height <= 0) return
    const cx = rect.left + rect.width * 0.5
    const cy = rect.top + rect.height * 0.45
    const dx = e.clientX - cx
    const dy = e.clientY - cy
    if (Math.hypot(dx, dy) < 28) return

    const dir = computeLookDirection(dx, dy)
    applyMotionVisual('look', dir)
    if (lookTimer !== null) window.clearTimeout(lookTimer)
    lookTimer = window.setTimeout(() => {
      lookTimer = null
      if (active && !paused && currentMotion === 'look') {
        applyMotionVisual('idle')
      }
    }, LOOK_RESET_MS)
  }

  const onVisibilityChange = () => {
    syncDomPaused()
  }

  const onReducedMotionChange = () => {
    if (manualPause === null) {
      paused = reducedMotion.matches
      syncDomPaused()
      notify()
    }
  }

  const bindListeners = () => {
    if (listenersBound) return
    listenersBound = true
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('visibilitychange', onVisibilityChange)
    reducedMotion.addEventListener('change', onReducedMotionChange)
  }

  const unbindListeners = () => {
    if (!listenersBound) return
    listenersBound = false
    window.removeEventListener('pointermove', onPointerMove)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    reducedMotion.removeEventListener('change', onReducedMotionChange)
  }

  const controller: StudioChibiController = {
    setActive(next: boolean) {
      if (destroyed || next === active) return
      active = next
      stage.hidden = !active
      if (active) {
        if (manualPause === null) paused = reducedMotion.matches
        bindListeners()
        if (currentMotion === 'reaction' && currentReaction) {
          applyReactionVisual(currentReaction)
        } else {
          applyMotionVisual('idle')
        }
      } else {
        clearTimers()
        delete stage.dataset.chibiEffect
        unbindListeners()
        syncDomPaused()
        notify()
      }
    },
    isActive: () => active,
    isPaused: () => paused,
    setPaused(next: boolean) {
      manualPause = next
      paused = next
      if (paused) {
        clearTimers()
      } else if (active && currentMotion === 'reaction') {
        scheduleRevert(1800)
      }
      syncDomPaused()
      notify()
    },
    togglePause() {
      controller.setPaused(!paused)
    },
    look(direction) {
      if (!active || destroyed) return
      clearTimers()
      delete stage.dataset.chibiEffect
      applyMotionVisual('look', direction)
    },
    playMotion(motion: PetMotionName, durationMs = 2000) {
      if (destroyed) return
      if (!active) {
        currentMotion = motion
        currentReaction = null
        currentLabel = motion
        return
      }
      if (lookTimer !== null) {
        window.clearTimeout(lookTimer)
        lookTimer = null
      }
      if (revertTimer !== null) window.clearTimeout(revertTimer)
      applyMotionVisual(motion)
      if (motion === 'jumping') triggerEffect('hop')
      else if (motion === 'failed') triggerEffect('shake')
      if (motion !== 'idle' && motion !== 'waiting') {
        scheduleRevert(durationMs)
      }
    },
    playReaction(reaction: PetReactionName, durationMs = 2200) {
      if (destroyed) return
      if (!active) {
        currentMotion = 'reaction'
        currentReaction = reaction
        currentLabel = reaction
        return
      }
      if (lookTimer !== null) {
        window.clearTimeout(lookTimer)
        lookTimer = null
      }
      applyReactionVisual(reaction)
      if (reaction === 'angry') triggerEffect('shake')
      scheduleRevert(durationMs)
    },
    getLabel: () => currentLabel,
    destroy() {
      if (destroyed) return
      destroyed = true
      active = false
      clearTimers()
      unbindListeners()
    },
  }

  return controller
}
