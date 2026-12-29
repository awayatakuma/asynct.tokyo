import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:4321'
const out = 'tests/screens/' + (process.argv[2] || 'avatar-verified')
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const failures = []
const verify = (ok, label) => {
  if (!ok) failures.push(label)
}

try {
  // 1. Live rendering on Home (/), independence from water toggle, reload persistence, and visibility pause
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  page.on('pageerror', (e) => failures.push('pageerror: ' + e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(`HTTP ${r.status()}: ${r.url()}`)
  })

  await page.goto(base + '/')
  await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
    timeout: 8000,
  })

  const canvasDims = await page.evaluate(() => {
    const cv = document.querySelector('.term-canvas')
    return { w: cv.width, h: cv.height }
  })
  verify(
    canvasDims.w >= 220 &&
      canvasDims.w <= 640 &&
      canvasDims.h >= 220 &&
      canvasDims.h <= 640,
    `canvas resolution out of bounds: ${canvasDims.w}x${canvasDims.h}`,
  )

  const f0 = await page.evaluate(
    () => window.__asynctLabAvatar?.getFrameCount() ?? 0,
  )
  await page.waitForTimeout(700)
  const f1 = await page.evaluate(
    () => window.__asynctLabAvatar?.getFrameCount() ?? 0,
  )
  verify(f1 > f0 + 5, `avatar frames did not advance (${f0} -> ${f1})`)
  verify(f1 - f0 <= 30, `avatar fps cap exceeded (${f1 - f0} frames in 700ms)`)

  await page.screenshot({ path: out + '/home-live.png' })

  const heapMB = await page.evaluate(() =>
    performance.memory
      ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1)
      : null,
  )

  const waterRunningCount = () =>
    page.evaluate(
      () =>
        document
          .querySelector('.scenery')
          .getAnimations({ subtree: true })
          .filter((a) => a.playState === 'running').length,
    )

  await page.locator('[data-term-toggle]').click()
  await page.waitForTimeout(100)
  verify(
    (await page.locator('[data-term-root]').getAttribute('data-avatar-live')) ===
      'false',
    'avatar did not revert to static image on pause',
  )
  verify(
    (await page.evaluate(() => window.__asynctLabAvatar?.isRunning())) === false,
    'avatar loop still running after pause',
  )
  verify(
    (await waterRunningCount()) > 0,
    'pausing avatar unexpectedly paused water animation',
  )
  await page.screenshot({ path: out + '/home-paused.png' })

  // Reload remembers avatar pause
  await page.reload()
  await page.waitForTimeout(250)
  verify(
    (await page.locator('[data-term-root]').getAttribute('data-avatar-state')) ===
      'paused',
    'avatar pause not persisted across reload',
  )

  // Resume avatar -> live again; then pause water -> avatar stays running
  await page.locator('[data-term-toggle]').click()
  await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
    timeout: 8000,
  })
  await page.locator('.water-toggle').click()
  await page.waitForTimeout(150)
  verify((await waterRunningCount()) === 0, 'water toggle did not pause water')
  verify(
    (await page.evaluate(() => window.__asynctLabAvatar?.isRunning())) === true,
    'pausing water unexpectedly paused avatar',
  )
  await page.locator('.water-toggle').click()

  // Simulate hidden tab -> pauses loop, visible -> resumes
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(100)
  verify(
    (await page.evaluate(() => window.__asynctLabAvatar?.isRunning())) === false,
    'avatar did not pause on visibilityState=hidden',
  )
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(100)
  verify(
    (await page.evaluate(() => window.__asynctLabAvatar?.isRunning())) === true,
    'avatar did not resume on visibilityState=visible',
  )

  // Pointer tracking + portrait tap reaction test on Home
  await page.mouse.move(1100, 320)
  await page.waitForTimeout(200)
  await page.locator('[data-term-avatar-stage]').click()
  await page.waitForTimeout(350)
  verify(
    (await page.locator('.term-line.kind-voice').count()) >= 1,
    'tapping portrait did not emit voice line',
  )
  await page.screenshot({ path: out + '/home-tap-react.png' })

  // Navigate to /about and verify calm neutral resting expression (Portrait.astro)
  await page.goto(base + '/about')
  await page.waitForSelector('[data-avatar-root][data-avatar-live="true"]', {
    timeout: 8000,
  })
  const aboutExpr = await page
    .locator('[data-avatar-root]')
    .getAttribute('data-expression')
  verify(
    aboutExpr === 'neutral',
    `expected about resting expression neutral, got ${aboutExpr}`,
  )
  const af0 = await page.evaluate(
    () => window.__asynctAvatar?.getFrameCount() ?? 0,
  )
  await page.waitForTimeout(450)
  const af1 = await page.evaluate(
    () => window.__asynctAvatar?.getFrameCount() ?? 0,
  )
  verify(af1 > af0 + 2, `about avatar frames did not advance (${af0} -> ${af1})`)
  await page.screenshot({ path: out + '/about-live.png' })
  await page.close()

  // 2. prefers-reduced-motion: reduce -> stays paused and does not fetch avatar-rig
  const reduced = await browser.newPage({
    viewport: { width: 1440, height: 810 },
    reducedMotion: 'reduce',
  })
  let rigFetchedInReduced = false
  reduced.on('request', (req) => {
    if (req.url().includes('/avatar-rig/')) rigFetchedInReduced = true
  })
  await reduced.goto(base + '/')
  await reduced.waitForTimeout(350)
  verify(
    (await reduced.locator('[data-term-root]').getAttribute('data-avatar-state')) ===
      'paused',
    'reduced-motion did not start avatar paused',
  )
  verify(
    !rigFetchedInReduced,
    'reduced-motion fetched avatar-rig before user opt-in',
  )
  await reduced.close()

  // 3. WebGL2 unavailable -> clean static fallback without errors
  const noGl = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  noGl.on('pageerror', (e) => failures.push('noGl pageerror: ' + e.message))
  await noGl.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl2') return null
      return orig.call(this, type, ...args)
    }
  })
  await noGl.goto(base + '/')
  await noGl.waitForTimeout(350)
  verify(
    (await noGl.locator('[data-term-root]').getAttribute('data-avatar-state')) ===
      'fallback',
    'WebGL2 failure did not enter fallback state',
  )
  verify(
    await noGl.locator('[data-term-toggle]').isHidden(),
    'avatar toggle not hidden on WebGL2 fallback',
  )
  verify(
    await noGl
      .locator('.term-fallback')
      .evaluate((e) => e.naturalWidth > 0 && getComputedStyle(e).opacity === '1'),
    'static fallback image not visible on WebGL2 failure',
  )
  await noGl.close()

  assert.deepEqual(failures, [])
  console.log(
    `Avatar QA passed! canvas=${canvasDims.w}x${canvasDims.h}, frames_700ms=${f1 - f0}, jsHeapMB=${heapMB}`,
  )
} finally {
  await browser.close()
}
