declare module './deformer.js' {
  interface RigDeformerInstance {
    setModel(layers: unknown[], shapes: unknown): void
    setAnchors(anchors: unknown, rest: unknown, chest: unknown): void
    begin(params: Record<string, unknown>): void
    simulate(
      params: Record<string, unknown>,
      tSec: number,
      dtSec: number,
      simIdle: boolean,
    ): void
    deform(layer: unknown, params: Record<string, unknown>): void
    settle(): void
  }
  const RigDeformer: {
    create(canvas: { w: number; h: number }): RigDeformerInstance
    eyeSwap(ease: number): number
    mouthSwap(ease: number): number
  }
  export default RigDeformer
}

declare module './motion.js' {
  interface RigMotionInstance {
    idle(t: number, out: Record<string, number>): void
    blinking(
      t: number,
      dt: number,
      out: Record<string, number>,
      long?: boolean,
    ): void
    babble(t: number, out: Record<string, number>): void
    track(
      target: Record<string, number>,
      cur: Record<string, number>,
      ranges: Record<string, [number, number]>,
      dt: number,
      scale?: number,
    ): void
    irisSpring(dt: number, out: Record<string, number>): void
    reset(): void
    stopBlink(): void
    readonly blinkVariant: number
  }
  const RigMotion: {
    create(seed?: number): RigMotionInstance
  }
  export default RigMotion
}

declare module './renderer.js' {
  interface RigRendererInstance {
    upload(
      layer: Record<string, unknown>,
      mesh: {
        positions: Float32Array
        uvs: Float32Array
        indices: Uint16Array
        image: ImageBitmap | HTMLImageElement | ImageData
      },
    ): void
    dispose(layer: Record<string, unknown>): void
    destroy(): void
    positions(layer: Record<string, unknown>, data: Float32Array): void
    draw(frame: {
      width: number
      height: number
      viewportWidth?: number
      viewportHeight?: number
      view?: [number, number, number, number]
      background?: [number, number, number, number]
      masks: Array<{ L: Record<string, unknown>; side: string }>
      items: Array<{
        L: Record<string, unknown>
        alpha: number
        clip: string | null
      }>
    }): void
  }
  const RigRenderer: {
    create(gl: WebGL2RenderingContext): RigRendererInstance
  }
  export default RigRenderer
}
