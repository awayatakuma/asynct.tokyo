import {
  createAvatarEngine,
  type AvatarEngineHandle,
  type ExpressionName,
  type FramingPreset,
  type GestureName,
} from '../avatar-rig/engine'

export type AvatarLifecycleState = 'running' | 'paused' | 'fallback'

export interface LabAvatarDebugHandle {
  getFrameCount: () => number
  isRunning: () => boolean
  isReady: () => boolean
  getState: () => AvatarLifecycleState
  getActiveExpression: () => ExpressionName
  getActiveGesture: () => GestureName | null
  isTalking: () => boolean
  triggerGesture: (name: GestureName) => void
  setExpression: (name: ExpressionName) => void
  setTalking: (enabled: boolean) => void
  getCanvas: () => HTMLCanvasElement
}

declare global {
  interface Window {
    __asynctLabAvatar?: LabAvatarDebugHandle
  }
}

export interface LabAvatarControllerOptions {
  root: HTMLElement
  canvas: HTMLCanvasElement
  toggle?: HTMLButtonElement | null
  expression?: ExpressionName
  framing?: FramingPreset
  maxFps?: number
  maxResolution?: number
  observeViewport?: boolean
  pointerTracking?: boolean
  getPointerAnchor?: () => DOMRect
  onReady?: (controller: LabAvatarController) => void
  onStateChange?: (state: AvatarLifecycleState, live: boolean, ready: boolean) => void
  onPointerNormalized?: (nx: number, ny: number) => void
}

export interface LabAvatarController {
  setExpression: (name: ExpressionName) => void
  triggerGesture: (name: GestureName) => void
  setTalking: (enabled: boolean, autoStopMs?: number) => void
  speak: (text: string, baseCharMs?: number) => number
  stopSpeaking: () => void
  setGazeEnabled: (enabled: boolean) => void
  setGazeOverride: (nx: number | null, ny: number | null, durationMs?: number) => void
  setObserveViewport: (enabled: boolean) => void
  setDesiredRunning: (running: boolean, persist?: boolean) => void
  isRunning: () => boolean
  isReady: () => boolean
  isFailed: () => boolean
  isReducedMotion: () => boolean
  getState: () => AvatarLifecycleState
  getActiveExpression: () => ExpressionName
  getActiveGesture: () => GestureName | null
  getEngine: () => AvatarEngineHandle | null
  destroy: () => void
}

const STORAGE_KEY = 'asynctos:avatar'
const MAX_RESTORE_ATTEMPTS = 2

const readSaved = (): 'running' | 'paused' | null => {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'running' || value === 'paused' ? value : null
  } catch {
    return null
  }
}

const savePreference = (state: 'running' | 'paused') => {
  try {
    localStorage.setItem(STORAGE_KEY, state)
  } catch {}
}

export function createLabAvatarController(
  options: LabAvatarControllerOptions,
): LabAvatarController {
  const {
    root,
    canvas,
    toggle = null,
    expression = 'smile',
    framing = 'home',
    maxFps = 30,
    maxResolution = 640,
    observeViewport: initialObserveViewport = true,
    pointerTracking = true,
    getPointerAnchor,
    onReady,
    onStateChange,
    onPointerNormalized,
  } = options

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  let engine: AvatarEngineHandle | null = null
  let loading: Promise<void> | null = null
  let ready = false
  let failed = false
  let contextLost = false
  let restoreAttempts = 0
  let desiredRunning = false
  let inViewport = true
  let observeViewport = initialObserveViewport
  let pageHidden = false
  let destroyed = false
  let readyCallbackFired = false

  let currentExpr: ExpressionName = expression
  let talking = false
  let talkTimer: number | null = null
  let gazeEnabled = true
  let gazeOverrideX: number | null = null
  let gazeOverrideY: number | null = null
  let gazeOverrideTimer: number | null = null
  let pendingGesture: GestureName | null = null

  const isElementInViewport = () => {
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) return true
    return rect.bottom > 0 && rect.top < window.innerHeight
  }

  const getState = (): AvatarLifecycleState => {
    if (failed) return 'fallback'
    return desiredRunning ? 'running' : 'paused'
  }

  const syncUi = () => {
    const state = getState()
    if (failed) {
      root.dataset.avatarState = 'fallback'
      root.dataset.avatarLive = 'false'
      root.dataset.avatarReady = 'false'
      if (toggle) toggle.hidden = true
      onStateChange?.('fallback', false, false)
      return
    }

    if (toggle) {
      toggle.hidden = false
      toggle.setAttribute('aria-pressed', String(desiredRunning))
      const label = desiredRunning
        ? 'Pause 2.5D avatar animation'
        : 'Resume 2.5D avatar animation'
      toggle.setAttribute('aria-label', label)
      toggle.title = label
    }

    const isCanvasReady = ready && !contextLost && !!engine
    const isLive = desiredRunning && isCanvasReady
    root.dataset.avatarState = state
    root.dataset.avatarLive = isLive ? 'true' : 'false'
    root.dataset.avatarReady = isCanvasReady ? 'true' : 'false'
    onStateChange?.(state, isLive, isCanvasReady)
  }

  const syncPlayback = () => {
    if (!engine || destroyed) return
    const viewportOk = !observeViewport || inViewport
    const shouldTick =
      !pageHidden &&
      desiredRunning &&
      viewportOk &&
      document.visibilityState === 'visible'
    if (shouldTick) {
      engine.start()
    } else {
      engine.pause()
    }
  }

  const exposeDebugHandle = () => {
    window.__asynctLabAvatar = {
      getFrameCount: () => engine?.getFrameCount() ?? 0,
      isRunning: () => engine?.isRunning() ?? false,
      isReady: () => ready && !contextLost && !!engine,
      getState,
      getActiveExpression: () => engine?.getActiveExpression() ?? currentExpr,
      getActiveGesture: () => engine?.getActiveGesture() ?? null,
      isTalking: () => talking,
      triggerGesture: (name: GestureName) => controller.triggerGesture(name),
      setExpression: (name: ExpressionName) => controller.setExpression(name),
      setTalking: (enabled: boolean) => controller.setTalking(enabled),
      getCanvas: () => canvas,
    }
  }

  const ensureEngine = () => {
    if (engine || loading || failed || destroyed || contextLost) return
    loading = createAvatarEngine({
      canvas,
      expression: currentExpr,
      framing,
      maxFps,
      maxResolution,
      onReady: () => {
        ready = true
        syncUi()
      },
      onContextLost: () => {
        contextLost = true
        ready = false
        if (engine) {
          engine.destroy()
          engine = null
        }
        syncUi()
      },
      onError: () => {
        failed = true
        ready = false
        if (engine) {
          engine.destroy()
          engine = null
        }
        syncUi()
      },
    })
      .then((handle) => {
        if (destroyed) {
          handle.destroy()
          return
        }
        engine = handle
        ready = true
        restoreAttempts = 0
        engine.setExpression(currentExpr)
        engine.setTalking(talking)
        engine.setGazeEnabled(gazeEnabled)
        if (gazeOverrideX !== null && gazeOverrideY !== null) {
          engine.setPointer(gazeOverrideX, gazeOverrideY)
        }
        if (pendingGesture) {
          const g = pendingGesture
          pendingGesture = null
          engine.triggerGesture(g)
        }
        exposeDebugHandle()
        syncUi()
        if (!pageHidden && document.visibilityState === 'visible') {
          if (desiredRunning) {
            syncPlayback()
          } else {
            engine.renderOnce(true)
          }
        }
        if (!readyCallbackFired) {
          readyCallbackFired = true
          onReady?.(controller)
        }
      })
      .catch(() => {
        if (destroyed) return
        failed = true
        ready = false
        syncUi()
      })
      .finally(() => {
        loading = null
      })
  }

  const setDesiredRunning = (next: boolean, persist = false) => {
    desiredRunning = next
    if (persist && !reducedMotion.matches) {
      savePreference(next ? 'running' : 'paused')
    }
    if (desiredRunning && !failed) {
      ensureEngine()
    }
    syncUi()
    syncPlayback()
  }

  const syncInitial = () => {
    const saved = readSaved()
    if (reducedMotion.matches) {
      setDesiredRunning(false, false)
    } else if (saved) {
      setDesiredRunning(saved === 'running', false)
    } else {
      setDesiredRunning(true, false)
    }
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!pointerTracking || event.pointerType !== 'mouse') return
    const rect = getPointerAnchor
      ? getPointerAnchor()
      : canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const cx = rect.left + rect.width * 0.5
    const cy = rect.top + rect.height * 0.36
    const radius = Math.max(window.innerWidth * 0.42, rect.width * 1.4, 240)
    const nx = Math.max(-1, Math.min(1, (event.clientX - cx) / radius))
    const ny = Math.max(-1, Math.min(1, -(event.clientY - cy) / radius))
    onPointerNormalized?.(nx, ny)
    if (engine && engine.isRunning() && gazeOverrideX === null) {
      engine.setPointer(nx, ny)
    }
  }

  const resetPointer = () => {
    onPointerNormalized?.(0, 0)
    if (gazeOverrideX === null) {
      engine?.setPointer(0, 0)
    }
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', resetPointer)
  window.addEventListener('blur', resetPointer)

  const onToggleClick = () => {
    if (failed) return
    setDesiredRunning(!desiredRunning, true)
  }
  toggle?.addEventListener('click', onToggleClick)

  const onReducedMotionChange = () => {
    syncInitial()
  }
  reducedMotion.addEventListener('change', onReducedMotionChange)

  const onVisibilityChange = () => {
    syncPlayback()
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  let io: IntersectionObserver | null = null
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === root) {
            inViewport = entry.isIntersecting
            syncPlayback()
          }
        }
      },
      { threshold: 0.05 },
    )
    io.observe(root)
  }

  const onContextRestored = () => {
    if (destroyed || !contextLost) return
    if (restoreAttempts >= MAX_RESTORE_ATTEMPTS) {
      contextLost = false
      failed = true
      syncUi()
      return
    }
    restoreAttempts += 1
    contextLost = false
    if (desiredRunning && !pageHidden) {
      ensureEngine()
    }
    syncUi()
    syncPlayback()
  }
  canvas.addEventListener('webglcontextrestored', onContextRestored)

  const onPageHide = (event: PageTransitionEvent) => {
    pageHidden = true
    resetPointer()
    if (event.persisted) {
      engine?.pause()
      return
    }
    controller.destroy()
  }

  const onPageShow = (event: PageTransitionEvent) => {
    pageHidden = false
    if (!event.persisted || destroyed) return
    inViewport = isElementInViewport()
    if (engine) {
      const gl = canvas.getContext('webgl2')
      if (gl?.isContextLost()) {
        engine.destroy()
        engine = null
        ready = false
      }
    }
    syncInitial()
  }

  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)

  const controller: LabAvatarController = {
    setExpression(name: ExpressionName) {
      currentExpr = name
      if (engine) {
        engine.setExpression(name)
        if (!desiredRunning && ready && !contextLost) {
          engine.renderOnce(true)
        }
      }
    },
    triggerGesture(name: GestureName) {
      if (engine && desiredRunning) {
        engine.triggerGesture(name)
      } else if (loading && desiredRunning) {
        pendingGesture = name
      }
    },
    setTalking(enabled: boolean, autoStopMs?: number) {
      if (talkTimer !== null) {
        window.clearTimeout(talkTimer)
        talkTimer = null
      }
      talking = enabled
      engine?.setTalking(enabled)
      if (enabled && autoStopMs && autoStopMs > 0) {
        talkTimer = window.setTimeout(() => {
          talkTimer = null
          talking = false
          engine?.setTalking(false)
        }, autoStopMs)
      }
    },
    speak(text: string, baseCharMs = 42) {
      if (talkTimer !== null) {
        window.clearTimeout(talkTimer)
        talkTimer = null
      }
      talking = false
      engine?.setTalking(false)
      if (!engine || !desiredRunning) return 0
      const totalMs = engine.speak(text, baseCharMs)
      if (totalMs > 0) {
        talking = true
        talkTimer = window.setTimeout(() => {
          talkTimer = null
          talking = false
        }, totalMs + 60)
      }
      return totalMs
    },
    stopSpeaking() {
      if (talkTimer !== null) {
        window.clearTimeout(talkTimer)
        talkTimer = null
      }
      talking = false
      engine?.stopSpeaking()
      engine?.setTalking(false)
    },
    setGazeEnabled(enabled: boolean) {
      gazeEnabled = enabled
      engine?.setGazeEnabled(enabled)
    },
    setGazeOverride(nx: number | null, ny: number | null, durationMs?: number) {
      if (gazeOverrideTimer !== null) {
        window.clearTimeout(gazeOverrideTimer)
        gazeOverrideTimer = null
      }
      gazeOverrideX = nx
      gazeOverrideY = ny
      if (nx !== null && ny !== null) {
        engine?.setPointer(nx, ny)
        if (durationMs && durationMs > 0) {
          gazeOverrideTimer = window.setTimeout(() => {
            gazeOverrideTimer = null
            gazeOverrideX = null
            gazeOverrideY = null
            engine?.setPointer(0, 0)
          }, durationMs)
        }
      } else {
        engine?.setPointer(0, 0)
      }
    },
    setObserveViewport(enabled: boolean) {
      observeViewport = enabled
      if (!enabled) inViewport = true
      else inViewport = isElementInViewport()
      syncPlayback()
    },
    setDesiredRunning,
    isRunning: () => engine?.isRunning() ?? false,
    isReady: () => ready && !contextLost && !!engine,
    isFailed: () => failed,
    isReducedMotion: () => reducedMotion.matches,
    getState,
    getActiveExpression: () => engine?.getActiveExpression() ?? currentExpr,
    getActiveGesture: () => engine?.getActiveGesture() ?? null,
    getEngine: () => engine,
    destroy() {
      if (destroyed) return
      destroyed = true
      if (talkTimer !== null) window.clearTimeout(talkTimer)
      if (gazeOverrideTimer !== null) window.clearTimeout(gazeOverrideTimer)
      window.removeEventListener('pointermove', onPointerMove)
      document.documentElement.removeEventListener('pointerleave', resetPointer)
      window.removeEventListener('blur', resetPointer)
      toggle?.removeEventListener('click', onToggleClick)
      reducedMotion.removeEventListener('change', onReducedMotionChange)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      canvas.removeEventListener('webglcontextrestored', onContextRestored)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      io?.disconnect()
      engine?.destroy()
      engine = null
    },
  }

  exposeDebugHandle()
  syncInitial()

  return controller
}
