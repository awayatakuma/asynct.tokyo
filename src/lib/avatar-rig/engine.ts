/**
 * Live WebGL2 2.5D Full-Body Avatar Engine powered by Anime2.5DRig (MIT License, Copyright (c) 2026 hakoniwa).
 *
 * Designed for low-overhead web embedding:
 * - Loads pre-converted full-body rig.json + meshes.bin + 1:1 WebP layer textures (no PSD or ag-psd in browser).
 * - Renders directly to WebGL2 canvas with configurable camera framing (supports retro pop-out framing).
 * - Uses native Anime2.5DRig armY / armPos + torso + head + hair physics for anatomically connected gestures.
 * - Capped to ~30 fps and bounded canvas resolution (<= 640px) for low CPU/GPU usage.
 * - Cleanly pauses/resumes and releases GPU resources on destroy or context loss.
 */

import RigDeformer from './vendor/deformer.js'
import RigMotion from './vendor/motion.js'
import RigRenderer from './vendor/renderer.js'
import {
  buildLipSyncTimeline,
  sampleLipSync,
  type LipSyncTimeline,
} from './lipsync'

export type ExpressionName =
  | 'neutral'
  | 'smile'
  | 'happy'
  | 'surprised'
  | 'troubled'
  | 'thinking'
  | 'sad'
  | 'confident'
  | 'embarrassed'
  | 'eyes_closed'

export type GestureName =
  | 'cheer'
  | 'bow'
  | 'confident'
  | 'thinking'
  | 'embarrassed'
  | 'nod'

export type FramingPreset = 'home' | 'about'

interface MeshSlice {
  offset: number
  length: number
}

interface RigLayerManifest {
  id: string
  name: string
  bn: string
  z: number
  x: number
  y: number
  w: number
  h: number
  depth: number
  visible: boolean
  opacity: number
  fade?: string
  side?: string
  group?: string
  phys?: string
  texture: string
  mesh: {
    pos: MeshSlice
    uv: MeshSlice
    idx: MeshSlice
  }
  [key: string]: unknown
}

interface RigManifest {
  version: number
  model?: string
  canvas: { w: number; h: number }
  bounds?: { x0: number; y0: number; x1: number; y1: number }
  anchors: {
    face: {
      x0: number
      y0: number
      x1: number
      y1: number
      cx: number
      cy: number
    }
    neckPivot: { cx: number; cy: number }
    neckBottom: number
    [key: string]: unknown
  }
  shapes: Record<string, unknown>
  params: Record<string, number>
  expressions: Record<
    string,
    { params: Record<string, number>; blinkVariant?: number }
  >
  layers: RigLayerManifest[]
}

interface PreparedLayer extends Record<string, unknown> {
  id: string
  name: string
  bn: string
  visible: boolean
  opacity: number
  fade?: string
  side?: string
  base: Float32Array
  cur: Float32Array
}

interface ActiveGesture {
  name: GestureName
  startSec: number
  durationSec: number
}

interface GestureEval {
  expression: ExpressionName
  angleX?: number
  angleY?: number
  angleZ?: number
  body?: number
  bodyTurn?: number
  armY?: number
  armPos?: number
  armSwingR?: number
  armSwingL?: number
  eyeOpenL?: number
  eyeOpenR?: number
}

export interface AvatarEngineOptions {
  canvas: HTMLCanvasElement
  expression: ExpressionName
  framing?: FramingPreset
  baseUrl?: string
  wink?: boolean
  maxFps?: number
  maxResolution?: number
  onReady?: () => void
  onError?: (error: unknown) => void
  onContextLost?: () => void
}

export interface AvatarEngineHandle {
  start(): void
  pause(): void
  destroy(): void
  renderOnce(snapExpression?: boolean): void
  isRunning(): boolean
  getFrameCount(): number
  setPointer(nx: number, ny: number): void
  setExpression(name: ExpressionName): void
  setTalking(enabled: boolean): void
  speak(text: string, baseCharMs?: number): number
  stopSpeaking(): void
  setGazeEnabled(enabled: boolean): void
  triggerGesture(name: GestureName): void
  getActiveExpression(): ExpressionName
  getActiveGesture(): GestureName | null
}

const DEFAULTS: Record<string, number> = {
  angleX: 0,
  angleY: 0,
  angleZ: 0,
  eyeOpenL: 1,
  eyeOpenR: 1,
  eyeX: 0,
  eyeY: 0,
  brow: 0,
  mouthOpen: 0,
  mouthForm: 0,
  mouthCY: 0,
  body: 0,
  physAmp: 0.85,
  soft: 1.4,
  browAngL: 0,
  browAngR: 0,
  browAngSym: 0,
  bangL: 0,
  bangC: 0,
  bangR: 0,
  armY: 0,
  armPos: 0,
  armSwingR: 0,
  armSwingL: 0,
  bust: 0.12,
  bustY: 1,
  irisScale: 1,
  mouthEase: 0.42,
  eyeEase: 0.3,
  fhAmp: 0.95,
  fhSoft: 0.45,
  eyeCY: 0,
  eyeCAng: 0,
  mouthCAng: 0,
  eyeScaleL: 1,
  eyeScaleR: 1,
  mouthScale: 1,
  accAmp: 0.72,
  bodyTurn: 0,
  volume: 0.82,
  mouthWide: 0,
  wind: 0.28,
  blushOpacity: 0,
}

const RANGES: Record<string, [number, number]> = {
  angleX: [-1, 1],
  angleY: [-1, 1],
  angleZ: [-1, 1],
  eyeOpenL: [0, 1],
  eyeOpenR: [0, 1],
  eyeX: [-1, 1],
  eyeY: [-1, 1],
  brow: [-1, 1],
  browAngSym: [-1, 1],
  browAngL: [-1, 1],
  browAngR: [-1, 1],
  irisScale: [0.75, 1.15],
  mouthOpen: [0, 1],
  mouthForm: [-1, 1],
  mouthWide: [-1, 1],
  mouthCAng: [-1, 1],
  mouthScale: [0.75, 1.2],
  mouthCY: [-0.5, 0.5],
  blushOpacity: [0, 1],
  body: [-1, 1],
  bodyTurn: [-1, 1],
  armY: [-1, 1],
  armPos: [-1, 1],
  armSwingR: [-1, 1],
  armSwingL: [-1, 1],
}

const TRACKED_KEYS = Object.keys(RANGES)

const GESTURE_DURATIONS: Record<GestureName, number> = {
  cheer: 2.4,
  bow: 2.0,
  confident: 2.1,
  thinking: 2.2,
  embarrassed: 2.2,
  nod: 1.3,
}

// Bust-up rig uses full 1280x1280 canvas centered on the face.
const FACE_VIEW: [number, number, number, number] = [640, 640, 640, 640]

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const smooth = (t: number) => {
  const c = clamp(t, 0, 1)
  return c * c * (3 - 2 * c)
}
const easeOutCubic = (t: number) => {
  const c = clamp(t, 0, 1)
  return 1 - (1 - c) ** 3
}

function envelope(
  elapsed: number,
  duration: number,
  fadeIn = 0.3,
  fadeOut = 0.36,
): number {
  if (elapsed <= 0 || elapsed >= duration) return 0
  if (elapsed < fadeIn) return easeOutCubic(elapsed / fadeIn)
  if (elapsed > duration - fadeOut) return smooth((duration - elapsed) / fadeOut)
  return 1
}

function evaluateGesture(g: ActiveGesture, nowSec: number): GestureEval {
  const t = nowSec - g.startSec
  const dur = g.durationSec
  const env = envelope(t, dur)

  switch (g.name) {
    case 'cheer': {
      // Lively peace-sign wave: elbow-pivoted armSwingR wave + armY bounce + cute wink
      const wave = Math.sin(t * Math.PI * 3.0)
      const wink = t > 0.28 && t < dur - 0.55 ? 0 : 1
      return {
        expression: 'happy',
        angleX: -0.08 * env,
        angleY: (0.1 + 0.06 * wave) * env,
        angleZ: (0.16 + 0.07 * wave) * env,
        body: (-0.1 + 0.1 * wave) * env,
        bodyTurn: -0.1 * env,
        armY: (0.65 + 0.3 * wave) * env,
        armPos: (-0.25 - 0.1 * wave) * env,
        armSwingR: 0.95 * wave * env,
        armSwingL: (-0.5 - 0.25 * wave) * env,
        eyeOpenR: wink,
      }
    }
    case 'bow': {
      const down = smooth(t / 0.55)
      const up = t > dur - 0.65 ? smooth((dur - t) / 0.65) : 1
      const dip = Math.min(down, up)
      return {
        expression: dip > 0.35 ? 'eyes_closed' : 'smile',
        angleY: -0.78 * dip,
        angleZ: 0.04 * dip,
        body: 0.08 * dip,
        armPos: 0.22 * dip,
        armY: -0.25 * dip,
        armSwingR: 0.35 * dip,
        armSwingL: 0.55 * dip,
      }
    }
    case 'confident': {
      const pulse = Math.sin(t * Math.PI * 1.4)
      return {
        expression: 'confident',
        angleX: 0.18 * env,
        angleY: 0.1 * env,
        angleZ: -0.12 * env,
        body: 0.14 * env,
        bodyTurn: 0.14 * env,
        armY: (0.35 + 0.12 * pulse) * env,
        armPos: -0.15 * env,
        armSwingR: (-0.38 + 0.15 * pulse) * env,
        armSwingL: -0.45 * env,
      }
    }
    case 'thinking': {
      const sway = Math.sin(t * Math.PI * 1.1)
      return {
        expression: 'thinking',
        angleX: -0.18 * env,
        angleY: 0.08 * env,
        angleZ: (0.26 + 0.05 * sway) * env,
        body: -0.12 * env,
        armY: 0.25 * env,
        armSwingR: (0.25 + 0.2 * sway) * env,
        armSwingL: 0.3 * env,
      }
    }
    case 'embarrassed': {
      const sway = Math.sin(t * Math.PI * 1.8)
      return {
        expression: 'embarrassed',
        angleX: 0.14 * env,
        angleY: -0.1 * env,
        angleZ: (-0.22 + 0.06 * sway) * env,
        body: 0.1 * sway * env,
        armPos: 0.18 * env,
        armSwingR: (0.42 * sway) * env,
        armSwingL: 0.45 * env,
      }
    }
    case 'nod': {
      const u = clamp(t / dur, 0, 1)
      const dip = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI)
      return {
        expression: 'smile',
        angleY: -0.34 * Math.max(0, dip),
        angleZ: 0.05 * env,
        armY: 0.2 * env,
        armSwingR: -0.25 * Math.max(0, dip),
      }
    }
  }
}

function fadeAlpha(
  L: PreparedLayer,
  e: Record<string, number>,
  blinkVariant: number,
  alt: Record<string, boolean>,
): number {
  const mSwap = RigDeformer.mouthSwap(e.mouthEase ?? 0.42)
  const mOpenAlpha = smooth(((e.mouthOpen ?? 0) - mSwap) / 0.08)
  const mClosedAlpha = 1 - mOpenAlpha

  if (L.bn === 'facedetail') {
    if (L.name === 'facedetail_2') return clamp(e.tearsOpacity ?? 0, 0, 1)
    if (L.name === 'facedetail_3') return 0
    if (L.name === 'facedetail_4') return 0
    return clamp(e.blushOpacity ?? 0, 0, 1)
  }
  if (!L.fade) return 1
  const v = L.side === 'L' ? (e.eyeOpenL ?? 1) : (e.eyeOpenR ?? 1)
  const eyeAt = RigDeformer.eyeSwap(e.eyeEase ?? 0.3)
  const eyeOpenAlpha = smooth((v - eyeAt) / 0.06)
  const eyeClosedAlpha = 1 - eyeOpenAlpha
  if (L.fade === 'eyeOpen') return eyeOpenAlpha
  if (L.fade === 'eyeClose' || L.fade === 'eyeClose2') {
    const alternate = blinkVariant === 2 && !!(L.side && alt[L.side])
    return (L.fade === 'eyeClose2') !== alternate ? 0 : eyeClosedAlpha
  }
  if (L.fade === 'mouthOpen') return mOpenAlpha
  if (L.fade === 'mouthClose') return mClosedAlpha
  return 1
}

async function loadImageAsset(
  url: string,
  signal: AbortSignal,
): Promise<ImageBitmap | HTMLImageElement> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Failed to fetch texture: ${url} (${res.status})`)
  const blob = await res.blob()
  if (typeof createImageBitmap === 'function') {
    return await createImageBitmap(blob)
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    const objUrl = URL.createObjectURL(blob)
    img.onload = () => {
      URL.revokeObjectURL(objUrl)
      resolve(img)
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(objUrl)
      reject(err)
    }
    img.src = objUrl
  })
}

export async function createAvatarEngine(
  options: AvatarEngineOptions,
): Promise<AvatarEngineHandle> {
  const {
    canvas,
    expression,
    framing = 'home',
    baseUrl = '/avatar-rig',
    maxFps = 30,
    maxResolution = 640,
    onReady,
    onError,
    onContextLost,
  } = options

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
    preserveDrawingBuffer: true,
  })
  if (!gl) {
    throw new Error('WebGL2 unavailable')
  }

  const abort = new AbortController()
  let destroyed = false
  let running = false
  let rafId = 0
  let frameCount = 0
  let lastDrawMs = 0
  let simTime = 0
  const minFrameMs = 1000 / Math.max(10, maxFps)

  let pointerTargetX = 0
  let pointerTargetY = 0
  let pointerX = 0
  let pointerY = 0
  let currentBaseExpr: ExpressionName = expression
  let talking = false
  let speechTimeline: LipSyncTimeline | null = null
  let speechElapsedSec = 0
  let gazeEnabled = true
  let activeGesture: ActiveGesture | null = null

  const handleContextLost = (event: Event) => {
    event.preventDefault()
    running = false
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (onContextLost) {
      onContextLost()
    } else {
      onError?.(new Error('WebGL2 context lost'))
    }
  }
  canvas.addEventListener('webglcontextlost', handleContextLost)

  const [manifestRes, meshesRes] = await Promise.all([
    fetch(`${baseUrl}/rig.json`, { signal: abort.signal }),
    fetch(`${baseUrl}/meshes.bin`, { signal: abort.signal }),
  ])
  if (!manifestRes.ok || !meshesRes.ok) {
    throw new Error('Failed to load avatar rig metadata')
  }
  const [manifest, meshesBuf] = (await Promise.all([
    manifestRes.json(),
    meshesRes.arrayBuffer(),
  ])) as [RigManifest, ArrayBuffer]

  const bitmaps = await Promise.all(
    manifest.layers.map((layer) =>
      loadImageAsset(`${baseUrl}/${layer.texture}`, abort.signal),
    ),
  )

  if (destroyed) {
    for (const bmp of bitmaps) {
      if ('close' in bmp) bmp.close()
    }
    throw new Error('Avatar engine destroyed during load')
  }

  const renderer = RigRenderer.create(gl)
  const layers: PreparedLayer[] = []
  const alt: Record<string, boolean> = { L: false, R: false }

  for (let i = 0; i < manifest.layers.length; i++) {
    const meta = manifest.layers[i]
    const bmp = bitmaps[i]
    const pos = new Float32Array(
      meshesBuf,
      meta.mesh.pos.offset,
      meta.mesh.pos.length,
    )
    const uvs = new Float32Array(
      meshesBuf,
      meta.mesh.uv.offset,
      meta.mesh.uv.length,
    )
    const indices = new Uint16Array(
      meshesBuf,
      meta.mesh.idx.offset,
      meta.mesh.idx.length,
    )

    const L: PreparedLayer = {
      ...meta,
      base: new Float32Array(pos),
      cur: new Float32Array(pos),
    }
    renderer.upload(L, { positions: L.cur, uvs, indices, image: bmp })
    if ('close' in bmp) bmp.close()

    if (L.fade === 'eyeClose2' && L.side && L.visible && L.opacity > 0) {
      alt[L.side] = true
    }
    layers.push(L)
  }

  const W = manifest.canvas.w
  const H = manifest.canvas.h
  void framing
  const A = JSON.parse(
    JSON.stringify(manifest.anchors),
  ) as RigManifest['anchors']
  const fh = A.face.y1 - A.face.y0
  const chest = {
    cx: A.neckPivot.cx,
    cy: A.neckBottom + fh * 0.6,
    rx: Math.max(1, (A.face.x1 - A.face.x0) * 0.6),
    ry: Math.max(1, fh * 0.45),
  }

  const deformer = RigDeformer.create(manifest.canvas)
  deformer.setModel(layers, manifest.shapes)
  deformer.setAnchors(A, manifest.anchors, chest)

  const resolveExpr = (name: ExpressionName) => {
    const def =
      manifest.expressions[name] ?? manifest.expressions.smile ?? { params: {} }
    return {
      params: {
        ...DEFAULTS,
        ...manifest.params,
        ...def.params,
      } as Record<string, number>,
      blinkVariant: def.blinkVariant ?? 1,
    }
  }

  const baseExpr = resolveExpr(expression)
  const motion = RigMotion.create(expression === 'neutral' ? 202612 : 202601)
  const cur: Record<string, number> = {}
  for (const k of TRACKED_KEYS) cur[k] = baseExpr.params[k] ?? 0

  let viewportW = 512
  let viewportH = 512
  const syncCanvasSize = () => {
    const rect = canvas.getBoundingClientRect()
    const cssW = Math.max(rect.width, 220)
    const cssH = Math.max(rect.height, 220)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const scale = Math.min(1, maxResolution / Math.max(cssW * dpr, cssH * dpr))
    const nextW = Math.max(220, Math.round(cssW * dpr * scale))
    const nextH = Math.max(220, Math.round(cssH * dpr * scale))
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW
      canvas.height = nextH
    }
    viewportW = nextW
    viewportH = nextH
  }

  const renderStep = (dt: number) => {
    syncCanvasSize()
    simTime += dt

    if (
      activeGesture &&
      simTime >= activeGesture.startSec + activeGesture.durationSec
    ) {
      activeGesture = null
    }

    const gEval = activeGesture ? evaluateGesture(activeGesture, simTime) : null
    const activeName: ExpressionName = gEval?.expression ?? currentBaseExpr
    const activeExpr = resolveExpr(activeName)

    const pAlpha = 1 - Math.exp(-8.5 * dt)
    pointerX += ((gazeEnabled ? pointerTargetX : 0) - pointerX) * pAlpha
    pointerY += ((gazeEnabled ? pointerTargetY : 0) - pointerY) * pAlpha

    const target: Record<string, number> = {}
    for (const k of TRACKED_KEYS) target[k] = activeExpr.params[k] ?? 0

    const drift: Record<string, number> = {
      angleX: 0,
      angleY: 0,
      angleZ: 0,
      body: 0,
      bodyTurn: 0,
      eyeX: 0,
      eyeY: 0,
      brow: 0,
      mouthOpen: target.mouthOpen,
      mouthWide: 0,
      eyeOpenL: target.eyeOpenL,
      eyeOpenR: target.eyeOpenR,
    }
    motion.idle(simTime, drift)
    if (speechTimeline) {
      speechElapsedSec += dt
      const sample = sampleLipSync(speechTimeline, speechElapsedSec)
      if (speechElapsedSec >= speechTimeline.totalSec) {
        speechTimeline = null
        speechElapsedSec = 0
      } else {
        target.mouthOpen = Math.max(target.mouthOpen, sample.open)
        target.mouthWide += sample.wide * 0.85
        if (sample.active) {
          target.angleY += 0.04 * Math.sin(simTime * 5.2)
          target.brow += 0.09 * sample.open
        }
      }
    } else if (talking) {
      motion.babble(simTime, drift)
      target.mouthOpen = drift.mouthOpen
      target.mouthWide += drift.mouthWide
      target.brow += drift.brow
    }
    if (activeName !== 'eyes_closed' && gEval?.eyeOpenR !== 0) {
      motion.blinking(simTime, dt, drift, activeName === 'happy')
    }

    const gazeScale =
      activeGesture?.name === 'bow'
        ? 0.15
        : activeName === 'thinking'
          ? 0.3
          : activeGesture
            ? 0.65
            : 1.0
    target.eyeX += drift.eyeX * 0.6 + pointerX * 0.48 * gazeScale
    target.eyeY += drift.eyeY * 0.6 + pointerY * 0.34 * gazeScale
    target.angleX +=
      drift.angleX * 0.55 + pointerX * 0.28 * gazeScale + (gEval?.angleX ?? 0)
    target.angleY +=
      drift.angleY * 0.55 + pointerY * 0.2 * gazeScale + (gEval?.angleY ?? 0)
    target.angleZ +=
      drift.angleZ * 0.55 - pointerX * 0.08 * gazeScale + (gEval?.angleZ ?? 0)
    target.body +=
      drift.body * 0.55 + pointerX * 0.1 * gazeScale + (gEval?.body ?? 0)
    target.bodyTurn +=
      drift.bodyTurn * 0.55 +
      pointerX * 0.08 * gazeScale +
      (gEval?.bodyTurn ?? 0)
    target.armY +=
      Math.sin(simTime * 1.4) * 0.08 + (gEval?.armY ?? 0)
    target.armPos += gEval?.armPos ?? 0
    target.armSwingR +=
      Math.sin(simTime * 1.1) * 0.12 + (gEval?.armSwingR ?? 0)
    target.armSwingL +=
      Math.sin(simTime * 0.95 + 0.8) * 0.14 + (gEval?.armSwingL ?? 0)
    target.eyeOpenL =
      gEval?.eyeOpenL != null ? gEval.eyeOpenL : drift.eyeOpenL
    target.eyeOpenR =
      gEval?.eyeOpenR != null ? gEval.eyeOpenR : drift.eyeOpenR

    // A short automatic wink for the quiet profile portrait, using animation time.
    if (options.wink) {
      const t = (simTime + 9) % 14
      if (t < 0.48) {
        target.eyeOpenR *= Math.max(0, 1 - Math.min(t, 0.48 - t) / 0.1)
      }
    }
    motion.track(target, cur, RANGES, dt, 0.9)

    const e: Record<string, number> = {
      ...activeExpr.params,
      ...cur,
      irisBounceX: 1,
      irisBounceY: 1,
    }
    motion.irisSpring(dt, e)

    const phase = (simTime * 2 * Math.PI) / 4.2
    e.breath = 0.5 + 0.5 * Math.sin(phase + 0.3 * Math.sin(phase))
    e.breathHead = 0.5 + 0.5 * Math.sin(phase - 0.6)

    const paramsForDeformer = e as Record<string, unknown>
    paramsForDeformer.physics = true

    deformer.begin(paramsForDeformer)
    deformer.simulate(paramsForDeformer, simTime, dt, true)

    const blinkVariant =
      motion.blinkVariant === 2 ? 2 : activeExpr.blinkVariant
    const items: Array<{
      L: Record<string, unknown>
      alpha: number
      clip: string | null
    }> = []
    const masks: Array<{ L: Record<string, unknown>; side: string }> = []

    for (const L of layers) {
      const isMask = L.bn === 'eyewhite' && !!L.side
      const alpha = L.visible
        ? fadeAlpha(L, e, blinkVariant, alt) * L.opacity
        : 0
      if (alpha < 0.004 && !isMask) continue
      deformer.deform(L, paramsForDeformer)
      renderer.positions(L, L.cur)
      if (isMask && L.side) masks.push({ L, side: L.side })
      if (alpha >= 0.004) {
        items.push({
          L,
          alpha,
          clip: L.bn === 'irides' && L.side ? L.side : null,
        })
      }
    }

    renderer.draw({
      width: W,
      height: H,
      viewportWidth: viewportW,
      viewportHeight: viewportH,
      view: FACE_VIEW,
      background: [0, 0, 0, 0],
      masks,
      items,
    })
    frameCount += 1
  }

  renderStep(1 / 60)

  const tick = (nowMs: number) => {
    if (!running || destroyed) return
    rafId = requestAnimationFrame(tick)
    if (lastDrawMs > 0 && nowMs - lastDrawMs < minFrameMs) return
    const dt =
      lastDrawMs > 0 ? Math.min(0.05, (nowMs - lastDrawMs) / 1000) : 1 / 30
    lastDrawMs = nowMs
    try {
      renderStep(dt)
    } catch (err) {
      running = false
      cancelAnimationFrame(rafId)
      rafId = 0
      onError?.(err)
    }
  }

  let notifiedReady = false
  const start = () => {
    if (destroyed || running) return
    running = true
    lastDrawMs = 0
    if (!notifiedReady) {
      notifiedReady = true
      onReady?.()
    }
    rafId = requestAnimationFrame(tick)
  }

  const pause = () => {
    running = false
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    lastDrawMs = 0
  }

  const renderOnce = (snapExpression = true) => {
    if (destroyed) return
    if (snapExpression) {
      const activeExpr = resolveExpr(currentBaseExpr)
      for (const k of TRACKED_KEYS) {
        cur[k] = activeExpr.params[k] ?? 0
      }
    }
    try {
      renderStep(0)
      if (!notifiedReady) {
        notifiedReady = true
        onReady?.()
      }
    } catch (err) {
      onError?.(err)
    }
  }

  const setPointer = (nx: number, ny: number) => {
    pointerTargetX = clamp(nx, -1, 1)
    pointerTargetY = clamp(ny, -1, 1)
  }

  const setExpression = (name: ExpressionName) => {
    activeGesture = null
    currentBaseExpr = name
  }

  const setTalking = (enabled: boolean) => {
    talking = enabled
    if (!enabled) {
      speechTimeline = null
      speechElapsedSec = 0
    }
  }

  const speak = (text: string, baseCharMs = 42): number => {
    const trimmed = text.trim()
    if (!trimmed) {
      speechTimeline = null
      speechElapsedSec = 0
      return 0
    }
    const timeline = buildLipSyncTimeline(trimmed, baseCharMs)
    speechTimeline = timeline
    speechElapsedSec = 0
    return timeline.totalMs
  }

  const stopSpeaking = () => {
    speechTimeline = null
    speechElapsedSec = 0
  }

  const setGazeEnabled = (enabled: boolean) => {
    gazeEnabled = enabled
    if (!enabled) {
      pointerTargetX = 0
      pointerTargetY = 0
    }
  }

  const triggerGesture = (name: GestureName) => {
    activeGesture = {
      name,
      startSec: simTime,
      durationSec: GESTURE_DURATIONS[name] ?? 2.2,
    }
  }

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    pause()
    abort.abort()
    canvas.removeEventListener('webglcontextlost', handleContextLost)
    for (const L of layers) {
      renderer.dispose(L)
    }
    renderer.destroy()
  }

  return {
    start,
    pause,
    destroy,
    renderOnce,
    isRunning: () => running,
    getFrameCount: () => frameCount,
    setPointer,
    setExpression,
    setTalking,
    speak,
    stopSpeaking,
    setGazeEnabled,
    triggerGesture,
    getActiveExpression: () =>
      (activeGesture ? evaluateGesture(activeGesture, simTime).expression : null) ??
      currentBaseExpr,
    getActiveGesture: () => activeGesture?.name ?? null,
  }
}
