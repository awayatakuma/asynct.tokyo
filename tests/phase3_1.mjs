import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:4321'
const failures = []
const verify = (ok, label) => {
  if (!ok) failures.push(label)
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  ignoreDefaultArgs: ['--disable-back-forward-cache'],
})

try {
  // ---------------------------------------------------------------------------
  // P1-1. /avatar async init race conditions (held rig.json via page.route)
  // ---------------------------------------------------------------------------
  {
    const withHeldRig = async (opts, fn) => {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 810 },
        ...opts,
      })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => failures.push('p1-1: ' + e.message))

      let releaseRig = () => {}
      let rigRequestedResolve = () => {}
      const rigRequested = new Promise((r) => {
        rigRequestedResolve = r
      })
      const rigGate = new Promise((r) => {
        releaseRig = r
      })

      await page.route('**/avatar-rig/rig.json', async (route) => {
        rigRequestedResolve()
        await rigGate
        await route.continue()
      })

      try {
        await fn(page, rigRequested, releaseRig)
      } finally {
        releaseRig()
        await ctx.close()
      }
    }

    // Case A: reduced-motion -> eyes_closed (starts load) -> Resume before load completes -> running after load
    await withHeldRig({ reducedMotion: 'reduce' }, async (page, rigRequested, releaseRig) => {
      await page.goto(base + '/avatar', { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('[data-expr-btn="eyes_closed"]:not([disabled])')
      await page.locator('[data-expr-btn="eyes_closed"]').click()
      await rigRequested
      await page.locator('[data-play-btn]').click()
      releaseRig()
      await page.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
        timeout: 10000,
      })
      await page.waitForTimeout(250)
      const f1 = await page.evaluate(() => ({
        running: !!window.__asynctStudio?.isRunning?.(),
        frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
        expr: window.__asynctStudio?.getActiveExpression?.(),
        status: document.querySelector('[data-studio-state-label]')?.textContent,
      }))
      await page.waitForTimeout(450)
      const f2 = await page.evaluate(() => ({
        running: !!window.__asynctStudio?.isRunning?.(),
        frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
      }))
      verify(
        f1.running && f2.running && f2.frames > f1.frames && f1.expr === 'eyes_closed',
        `P1-1A resume during init failed: f1=${JSON.stringify(f1)} f2=${JSON.stringify(f2)}`,
      )
    })

    // Case B: normal mode -> Pause before load completes -> stays paused after load
    await withHeldRig({}, async (page, rigRequested, releaseRig) => {
      await page.goto(base + '/avatar', { waitUntil: 'domcontentloaded' })
      await rigRequested
      await page.locator('[data-play-btn]').click()
      releaseRig()
      await page.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
        timeout: 10000,
      })
      await page.waitForTimeout(200)
      const f1 = await page.evaluate(() => ({
        running: !!window.__asynctStudio?.isRunning?.(),
        frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
        state: document.querySelector('[data-studio-frame]')?.dataset.studioState,
      }))
      await page.waitForTimeout(400)
      const f2 = await page.evaluate(
        () => window.__asynctStudio?.getFrameCount?.() ?? 0,
      )
      verify(
        f1.running === false && f1.state === 'paused' && f2 === f1.frames,
        `P1-1B pause during init failed: f1=${JSON.stringify(f1)} f2=${f2}`,
      )
    })

    // Case C: reduced-motion -> multiple expression clicks while loading -> final expression applied & paused
    await withHeldRig({ reducedMotion: 'reduce' }, async (page, rigRequested, releaseRig) => {
      await page.goto(base + '/avatar', { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('[data-expr-btn="eyes_closed"]:not([disabled])')
      await page.locator('[data-expr-btn="eyes_closed"]').click()
      await rigRequested
      await page.locator('[data-expr-btn="surprised"]').click()
      await page.locator('[data-expr-btn="confident"]').click()
      releaseRig()
      await page.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
        timeout: 10000,
      })
      await page.waitForTimeout(200)
      const res = await page.evaluate(() => ({
        running: !!window.__asynctStudio?.isRunning?.(),
        expr: window.__asynctStudio?.getActiveExpression?.(),
      }))
      verify(
        res.running === false && res.expr === 'confident',
        `P1-1C multi-expr during init failed: ${JSON.stringify(res)}`,
      )
    })

    // Case D: navigate away while loading -> no errors or stray draws
    await withHeldRig({}, async (page, rigRequested, releaseRig) => {
      await page.goto(base + '/avatar', { waitUntil: 'domcontentloaded' })
      await rigRequested
      await page.goto(base + '/works', { waitUntil: 'networkidle' })
      releaseRig()
      await page.waitForTimeout(300)
      verify(
        page.url().endsWith('/works'),
        `P1-1D navigate away during init failed: ${page.url()}`,
      )
    })

    console.log('P1-1. Async init race conditions OK')
  }

  // ---------------------------------------------------------------------------
  // P1-2. BFCache cross-page settings sync (avatar + water + reduced-motion)
  // ---------------------------------------------------------------------------
  {
    const attachPersistedTracker = (page) =>
      page.evaluate(() => {
        window.__bfPersisted = null
        window.addEventListener('pageshow', (e) => {
          window.__bfPersisted = e.persisted
        })
      })

    // 1) About running -> Home (/) pause -> Back to About => paused
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 } })
      const page = await ctx.newPage()
      await page.goto(base + '/about', { waitUntil: 'networkidle' })
      await page.waitForSelector('[data-avatar-root][data-avatar-live="true"]', {
        timeout: 10000,
      })
      await attachPersistedTracker(page)
      await page.goto(base + '/', { waitUntil: 'networkidle' })
      await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
        timeout: 10000,
      })
      await page.locator('[data-term-toggle]').click()
      await page.locator('.water-toggle').click()
      await page.waitForTimeout(120)
      await page.goBack({ waitUntil: 'commit' })
      await page.waitForFunction(() => window.__bfPersisted !== null, { timeout: 5000 })
      await page.waitForTimeout(300)
      const res = await page.evaluate(() => ({
        persisted: window.__bfPersisted,
        saved: localStorage.getItem('asynctos:avatar'),
        running: !!window.__asynctAvatar?.isRunning?.(),
        state: document.querySelector('[data-avatar-root]')?.dataset.avatarState,
        water: document.documentElement.dataset.water,
      }))
      verify(
        res.persisted === true &&
          res.saved === 'paused' &&
          res.running === false &&
          res.state === 'paused' &&
          res.water === 'paused',
        `P1-2A About(run)->Home(pause)->Back failed: ${JSON.stringify(res)}`,
      )
      await ctx.close()
    }

    // 2) About paused -> Home (/) resume -> Back to About => running & frames advance
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 } })
      const page = await ctx.newPage()
      await page.goto(base + '/', { waitUntil: 'networkidle' })
      await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
        timeout: 10000,
      })
      await page.locator('[data-term-toggle]').click()
      await page.waitForTimeout(120)
      await page.goto(base + '/about', { waitUntil: 'networkidle' })
      await page.waitForTimeout(150)
      await attachPersistedTracker(page)
      await page.goto(base + '/', { waitUntil: 'networkidle' })
      await page.waitForSelector('[data-term-toggle]:not([hidden])', { timeout: 10000 })
      await page.locator('[data-term-toggle]').click()
      await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
        timeout: 10000,
      })
      await page.goBack({ waitUntil: 'commit' })
      await page.waitForFunction(() => window.__bfPersisted !== null, { timeout: 5000 })
      await page.waitForTimeout(300)
      const f1 = await page.evaluate(() => ({
        persisted: window.__bfPersisted,
        saved: localStorage.getItem('asynctos:avatar'),
        running: !!window.__asynctAvatar?.isRunning?.(),
        frames: window.__asynctAvatar?.getFrameCount?.() ?? 0,
      }))
      await page.waitForTimeout(400)
      const f2 = await page.evaluate(
        () => window.__asynctAvatar?.getFrameCount?.() ?? 0,
      )
      verify(
        f1.persisted === true &&
          f1.saved === 'running' &&
          f1.running === true &&
          f2 > f1.frames,
        `P1-2B About(pause)->Home(run)->Back failed: f1=${JSON.stringify(f1)} f2=${f2}`,
      )
      await ctx.close()
    }

    // 3) OS reduced-motion enabled while away -> Back to Home => paused
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 } })
      const page = await ctx.newPage()
      await page.goto(base + '/', { waitUntil: 'networkidle' })
      await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
        timeout: 10000,
      })
      await attachPersistedTracker(page)
      await page.goto(base + '/works', { waitUntil: 'networkidle' })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goBack({ waitUntil: 'commit' })
      await page.waitForFunction(() => window.__bfPersisted !== null, { timeout: 5000 })
      await page.waitForTimeout(250)
      const res = await page.evaluate(() => ({
        persisted: window.__bfPersisted,
        running: !!window.__asynctLabAvatar?.isRunning?.(),
      }))
      verify(
        res.persisted === true && res.running === false,
        `P1-2C reduced-motion change before Back failed: ${JSON.stringify(res)}`,
      )
      await ctx.close()
    }

    console.log('P1-2. BFCache cross-page settings sync OK')
  }

  // ---------------------------------------------------------------------------
  // P1-3. iPhone safe-area simulation (4 inset combos x 9 pages)
  // ---------------------------------------------------------------------------
  {
    const insets = [
      [0, 0],
      [20, 0],
      [47, 34],
      [59, 34],
    ]
    const routes = [
      '/',
      '/about',
      '/works',
      '/blog',
      '/blog/how-to-deal-with-mdx',
      '/blog/tag/aws',
      '/avatar',
      '/terms',
      '/404',
    ]
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    })
    page.on('pageerror', (e) => failures.push('p1-3: ' + e.message))

    for (const [topInset, bottomInset] of insets) {
      let expectedMobileWinWidth = null
      for (const route of routes) {
        await page.goto(base + route, { waitUntil: 'load' })
        await page.evaluate(
          ([t, b]) => {
            document.documentElement.style.setProperty('--safe-top', `${t}px`)
            document.documentElement.style.setProperty('--safe', `${b}px`)
            window.scrollTo(0, 0)
          },
          [topInset, bottomInset],
        )
        await page.waitForTimeout(30)
        const geo = await page.evaluate(() => {
          const h = document.querySelector('header')?.getBoundingClientRect()
          const w = document.querySelector('.window')?.getBoundingClientRect()
          const footer = document.querySelector('footer').getBoundingClientRect()
          const footerLink = document.querySelector('footer a')?.getBoundingClientRect()
          return {
            footerHeight: footer.height,
            footerGap: Math.abs(window.innerHeight - footer.bottom),
            footerLinkClearance: footerLink ? window.innerHeight - footerLink.bottom : 0,
            headerBottom: h ? Math.round(h.bottom) : 0,
            windowTop: w ? Math.round(w.top) : 0,
            windowWidth: w ? Math.round(w.width * 10) / 10 : 0,
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          }
        })
        if (expectedMobileWinWidth === null) expectedMobileWinWidth = geo.windowWidth
        verify(
          Math.abs(geo.windowWidth - expectedMobileWinWidth) < 1,
          `P1-3 mobile window width mismatch on ${route}: got ${geo.windowWidth}, expected ${expectedMobileWinWidth}`,
        )
        verify(
          geo.windowTop >= geo.headerBottom - 1 && !geo.overflow &&
            Math.abs(geo.windowTop - (page.viewportSize().height * 0.08 + topInset)) < 1 &&
            Math.abs(geo.footerHeight - (28 + bottomInset)) < 1 &&
            geo.footerGap < 1 &&
            geo.footerLinkClearance >= bottomInset - 1,
          `P1-3 safe(${topInset}/${bottomInset}) ${route} overlap: ${JSON.stringify(geo)}`,
        )

        // Verify blog heading anchor jump stays below fixed header
        if (route === '/blog/how-to-deal-with-mdx' && topInset === 47) {
          const headingCheck = await page.evaluate(() => {
            const h2 = document.querySelector('.blog-prose h2')
            if (!h2) return { ok: true }
            h2.scrollIntoView()
            const hr = document.querySelector('header').getBoundingClientRect()
            const r = h2.getBoundingClientRect()
            return { ok: r.top >= hr.bottom - 1, top: Math.round(r.top), headerBottom: Math.round(hr.bottom) }
          })
          verify(
            headingCheck.ok,
            `P1-3 blog heading anchor hidden under header: ${JSON.stringify(headingCheck)}`,
          )
        }

        // Verify bottom-most link on /about Links tab is reachable above mobile dock
        if (route === '/about' && topInset === 47) {
          await page
            .locator('.about-tabs [role="tab"]')
            .filter({ hasText: 'Links' })
            .first()
            .click()
          await page.waitForTimeout(80)
          await page.evaluate(() =>
            window.scrollTo(0, document.documentElement.scrollHeight),
          )
          await page.waitForTimeout(60)
          const bottomCheck = await page.evaluate(() => {
            const dock = document.querySelector('.shortcuts').getBoundingClientRect()
            const win = document.querySelector('.window').getBoundingClientRect()
            return {
              winBottom: Math.round(win.bottom),
              dockTop: Math.round(dock.top),
              ok: win.bottom <= dock.top + 4,
            }
          })
          verify(
            bottomCheck.ok,
            `P1-3 /about bottom content covered by dock: ${JSON.stringify(bottomCheck)}`,
          )
        }
      }
    }
    await page.close()
    console.log('P1-3. iPhone safe-area simulation (4 presets x 9 pages) OK')
  }

  // ---------------------------------------------------------------------------
  // P2-1. WebGL context loss & restoration (WEBGL_lose_context)
  // ---------------------------------------------------------------------------
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    page.on('pageerror', (e) => failures.push('p2-1: ' + e.message))
    await page.goto(base + '/about', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-avatar-root][data-avatar-live="true"]', {
      timeout: 10000,
    })

    const hasExt = await page.evaluate(() => {
      const cv = document.querySelector('.portrait-canvas')
      const gl = cv?.getContext('webgl2')
      const ext = gl?.getExtension('WEBGL_lose_context')
      if (!ext) return false
      window.__loseExt = ext
      ext.loseContext()
      return true
    })
    if (hasExt) {
      await page.waitForTimeout(200)
      const lostState = await page.evaluate(() => ({
        live: document.querySelector('[data-avatar-root]')?.dataset.avatarLive,
        running: !!window.__asynctAvatar?.isRunning?.(),
      }))
      verify(
        lostState.live === 'false' && lostState.running === false,
        `P2-1 /about context lost fallback invalid: ${JSON.stringify(lostState)}`,
      )

      await page.evaluate(() => window.__loseExt?.restoreContext())
      await page.waitForSelector('[data-avatar-root][data-avatar-live="true"]', {
        timeout: 10000,
      })
      await page.waitForTimeout(350)
      const r1 = await page.evaluate(() => ({
        running: !!window.__asynctAvatar?.isRunning?.(),
        frames: window.__asynctAvatar?.getFrameCount?.() ?? 0,
      }))
      await page.waitForTimeout(400)
      const r2 = await page.evaluate(
        () => window.__asynctAvatar?.getFrameCount?.() ?? 0,
      )
      verify(
        r1.running && r2 > r1.frames,
        `P2-1 /about context restore did not resume: r1=${JSON.stringify(r1)} r2=${r2}`,
      )
    }

    // Also test Home (/) WebGL context loss & restoration
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
      timeout: 10000,
    })
    const hasHomeExt = await page.evaluate(() => {
      const cv = document.querySelector('.term-canvas')
      const gl = cv?.getContext('webgl2')
      const ext = gl?.getExtension('WEBGL_lose_context')
      if (!ext) return false
      window.__loseHomeExt = ext
      ext.loseContext()
      return true
    })
    if (hasHomeExt) {
      await page.waitForTimeout(200)
      const lostHome = await page.evaluate(() => ({
        live: document.querySelector('[data-term-root]')?.dataset.avatarLive,
        running: !!window.__asynctLabAvatar?.isRunning?.(),
      }))
      verify(
        lostHome.live === 'false' && lostHome.running === false,
        `P2-1 / context lost fallback invalid: ${JSON.stringify(lostHome)}`,
      )
      await page.evaluate(() => window.__loseHomeExt?.restoreContext())
      await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
        timeout: 10000,
      })
      await page.waitForTimeout(350)
      const h1 = await page.evaluate(() => ({
        running: !!window.__asynctLabAvatar?.isRunning?.(),
        frames: window.__asynctLabAvatar?.getFrameCount?.() ?? 0,
      }))
      await page.waitForTimeout(400)
      const h2 = await page.evaluate(
        () => window.__asynctLabAvatar?.getFrameCount?.() ?? 0,
      )
      verify(
        h1.running && h2 > h1.frames,
        `P2-1 / context restore did not resume: h1=${JSON.stringify(h1)} h2=${h2}`,
      )
    }

    // Also test /avatar context loss & restoration
    await page.goto(base + '/avatar', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
      timeout: 10000,
    })
    const hasStudioExt = await page.evaluate(() => {
      const cv = document.querySelector('.studio-canvas')
      const gl = cv?.getContext('webgl2')
      const ext = gl?.getExtension('WEBGL_lose_context')
      if (!ext) return false
      window.__loseStudioExt = ext
      ext.loseContext()
      return true
    })
    if (hasStudioExt) {
      await page.waitForTimeout(200)
      await page.evaluate(() => window.__loseStudioExt?.restoreContext())
      await page.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
        timeout: 10000,
      })
      await page.waitForTimeout(400)
      const s = await page.evaluate(() => ({
        running: !!window.__asynctStudio?.isRunning?.(),
        frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
      }))
      verify(
        s.running && s.frames > 1,
        `P2-1 studio context restore failed: ${JSON.stringify(s)}`,
      )
    }

    await page.close()
    console.log('P2-1. WebGL context loss & restoration OK')
  }

  // ---------------------------------------------------------------------------
  // P2-2. Widescreen Works CTA visibility (8 desktop resolutions x 6 works)
  // ---------------------------------------------------------------------------
  {
    const desktopSizes = [
      [1280, 720],
      [1366, 768],
      [1440, 810],
      [1600, 900],
      [1680, 900],
      [1920, 810],
      [1920, 1080],
      [2560, 1080],
    ]
    const workIds = [
      'sabidb',
      'mikanos',
      'monkey-lang',
      'dotfiles',
      'async_vrm',
      'portfolio',
    ]
    for (const [w, h] of desktopSizes) {
      const page = await browser.newPage({ viewport: { width: w, height: h } })
      await page.goto(base + '/works', { waitUntil: 'networkidle' })
      await page.waitForSelector('.ready')
      for (const id of workIds) {
        await page.locator('#' + id).click()
        await page.waitForSelector(`#panel-${id}:visible`)
        const vis = await page.evaluate((wid) => {
          const art = document.querySelector(`#panel-${wid}`)
          const v = art.querySelector('.visit')
          const ar = art.getBoundingClientRect()
          const vr = v.getBoundingClientRect()
          return {
            inView: vr.top >= ar.top - 1 && vr.bottom <= ar.bottom + 1,
            overflowPx: Math.round(vr.bottom - ar.bottom),
          }
        }, id)
        verify(
          vis.inView,
          `P2-2 Works ${w}x${h} ${id} CTA overflowPx=${vis.overflowPx}`,
        )
      }
      await page.close()
    }
    console.log('P2-2. Widescreen Works CTA (8 resolutions x 6 works) OK')
  }

  assert.deepEqual(failures, [])
  console.log('Phase 3.1 regression suite passed!')
} finally {
  await browser.close()
}
