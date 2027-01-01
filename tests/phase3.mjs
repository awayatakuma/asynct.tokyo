import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'

const base = 'http://127.0.0.1:4321'
const out = process.argv[2] || 'tests/screens/phase3'
mkdirSync(out, { recursive: true })

const failures = []
const verify = (ok, label) => {
  if (!ok) failures.push(label)
}

// Launch with BFCache enabled so pageshow.persisted === true can be verified directly
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  ignoreDefaultArgs: ['--disable-back-forward-cache'],
})

try {
  // ---------------------------------------------------------------------------
  // 1. Mobile /about & / header + bottom dock stacking (elementFromPoint)
  // ---------------------------------------------------------------------------
  {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    })
    page.on('pageerror', (e) => failures.push('mobile-stack: ' + e.message))
    await page.goto(base + '/about', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-avatar-root][data-avatar-live="true"]', {
      timeout: 10000,
    })
    verify(
      (await page.locator('.avatar-toggle').count()) === 0,
      'mobile /about should not render unused .avatar-toggle on quiet portrait',
    )
    await page.screenshot({ path: `${out}/after-mobile-about-top.png` })

    const frameBox = await page.locator('.portrait-frame').boundingBox()
    const headerBox = await page.locator('header').boundingBox()
    assert(frameBox && headerBox, 'missing portrait frame or header box on /about')

    // Sweep scroll positions where the portrait passes behind the fixed header
    const overlapY = Math.max(
      0,
      Math.round(frameBox.y + frameBox.height - headerBox.height / 2),
    )
    for (const dy of [-12, 0, 10]) {
      const y = Math.max(0, overlapY + dy)
      await page.evaluate((scrollY) => window.scrollTo(0, scrollY), y)
      await page.waitForTimeout(80)
      const hit = await page.evaluate(() => {
        const b = document.querySelector('.portrait-frame').getBoundingClientRect()
        const h = document.querySelector('header').getBoundingClientRect()
        const cx = b.left + b.width / 2
        const cy = Math.min(Math.max(b.bottom - 8, h.top + 4), h.bottom - 4)
        const el = document.elementFromPoint(cx, cy)
        return {
          inHeader: !!el?.closest('header'),
          inFrame: !!el?.closest('.portrait-frame'),
          tag: el?.tagName ?? null,
        }
      })
      verify(
        hit.inHeader && !hit.inFrame,
        `mobile /about overlap dy=${dy}: expected header hit, got ${JSON.stringify(hit)}`,
      )
      if (dy === 0) {
        await page.screenshot({ path: `${out}/after-mobile-about-overlap.png` })
      }
    }

    await page.evaluate((y) => window.scrollTo(0, y), overlapY + 180)
    await page.waitForTimeout(80)
    await page.screenshot({ path: `${out}/after-mobile-about-scrolled.png` })

    // Also verify Home mobile portrait toggle never pierces header or bottom dock
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
      timeout: 10000,
    })
    const homeBtn = await page.locator('[data-term-toggle]').boundingBox()
    const homeHeader = await page.locator('header').boundingBox()
    if (homeBtn && homeHeader) {
      const homeOverlapY = Math.max(
        0,
        Math.round(homeBtn.y - homeHeader.height / 2 + homeBtn.height / 2),
      )
      await page.evaluate((y) => window.scrollTo(0, y), homeOverlapY)
      await page.waitForTimeout(80)
      const homeHit = await page.evaluate(() => {
        const b = document.querySelector('[data-term-toggle]').getBoundingClientRect()
        const h = document.querySelector('header').getBoundingClientRect()
        if (b.bottom <= h.top || b.top >= h.bottom) return { overlapped: false }
        const cx = b.left + b.width / 2
        const cy = Math.min(Math.max(b.top + b.height / 2, h.top + 4), h.bottom - 4)
        const el = document.elementFromPoint(cx, cy)
        return {
          overlapped: true,
          inHeader: !!el?.closest('header'),
          inBtn: !!el?.closest('[data-term-toggle]'),
        }
      })
      if (homeHit.overlapped) {
        verify(
          homeHit.inHeader && !homeHit.inBtn,
          `mobile / overlap: expected header hit, got ${JSON.stringify(homeHit)}`,
        )
      }
    }
    await page.close()
    console.log('1. Mobile stacking checks OK')
  }

  // ---------------------------------------------------------------------------
  // 2. BFCache restoration (/, /about, /avatar) + manual pause persistence
  // ---------------------------------------------------------------------------
  {
    const testBfcache = async (path, waitSelector, getHandleExpr, label) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 } })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => failures.push(`bfcache-${label}: ` + e.message))
      await page.goto(base + path, { waitUntil: 'networkidle' })
      await page.waitForSelector(waitSelector, { timeout: 10000 })
      await page.evaluate(() => {
        window.__bfPersisted = null
        window.addEventListener('pageshow', (e) => {
          window.__bfPersisted = e.persisted
        })
      })
      await page.waitForTimeout(300)
      const beforeFrames = await page.evaluate(getHandleExpr)
      verify(beforeFrames.running && beforeFrames.frames > 0, `bfcache ${label} initial not running`)

      await page.goto(base + '/works', { waitUntil: 'networkidle' })
      await page.goBack({ waitUntil: 'commit' })
      await page.waitForFunction(() => window.__bfPersisted !== null, { timeout: 5000 })
      await page.waitForTimeout(400)
      const after1 = await page.evaluate(getHandleExpr)
      const persisted = await page.evaluate(() => window.__bfPersisted)
      await page.waitForTimeout(450)
      const after2 = await page.evaluate(getHandleExpr)

      verify(persisted === true, `bfcache ${label}: expected pageshow.persisted=true, got ${persisted}`)
      verify(after2.running === true, `bfcache ${label}: expected running=true after back`)
      verify(
        after2.frames > after1.frames,
        `bfcache ${label}: frames did not advance after back (${after1.frames} -> ${after2.frames})`,
      )
      await ctx.close()
    }

    await testBfcache(
      '/',
      '[data-term-root][data-avatar-live="true"]',
      () => ({
        running: !!window.__asynctLabAvatar?.isRunning?.(),
        frames: window.__asynctLabAvatar?.getFrameCount?.() ?? 0,
      }),
      'home',
    )
    await testBfcache(
      '/about',
      '[data-avatar-root][data-avatar-live="true"]',
      () => ({
        running: !!window.__asynctAvatar?.isRunning?.(),
        frames: window.__asynctAvatar?.getFrameCount?.() ?? 0,
      }),
      'about',
    )
    await testBfcache(
      '/avatar',
      '[data-studio-frame][data-studio-ready="true"]',
      () => ({
        running: !!window.__asynctStudio?.isRunning?.(),
        frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
      }),
      'studio',
    )

    // Manual pause state must NOT be overridden on BFCache back
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 } })
    const page = await ctx.newPage()
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-term-root][data-avatar-live="true"]', {
      timeout: 10000,
    })
    await page.evaluate(() => {
      window.__bfPersisted = null
      window.addEventListener('pageshow', (e) => {
        window.__bfPersisted = e.persisted
      })
    })
    await page.locator('[data-term-toggle]').click()
    await page.waitForTimeout(150)
    await page.goto(base + '/works', { waitUntil: 'networkidle' })
    await page.goBack({ waitUntil: 'commit' })
    await page.waitForFunction(() => window.__bfPersisted !== null, { timeout: 5000 })
    await page.waitForTimeout(350)
    const manualBack = await page.evaluate(() => ({
      persisted: window.__bfPersisted,
      running: !!window.__asynctLabAvatar?.isRunning?.(),
      state: document.querySelector('[data-term-root]')?.dataset.avatarState,
    }))
    verify(manualBack.persisted === true, `bfcache manual-pause: persisted=${manualBack.persisted}`)
    verify(
      manualBack.running === false && manualBack.state === 'paused',
      `bfcache manual-pause: unexpected resume ${JSON.stringify(manualBack)}`,
    )
    await ctx.close()
    console.log('2. BFCache restoration checks OK')
  }

  // ---------------------------------------------------------------------------
  // 3. /avatar Pause retains expression + paused expression switch + no rAF leak
  // ---------------------------------------------------------------------------
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    page.on('pageerror', (e) => failures.push('studio-pause: ' + e.message))
    await page.goto(base + '/avatar', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
      timeout: 10000,
    })

    const sampleCanvas = () =>
      page.evaluate(() => {
        const cv = document.querySelector('.studio-canvas')
        return cv ? cv.toDataURL('image/png') : ''
      })

    await page.locator('[data-expr-btn="eyes_closed"]').click()
    await page.waitForTimeout(450)
    await page.locator('[data-play-btn]').click()
    await page.waitForTimeout(150)

    const pausedInfo = await page.evaluate(() => {
      const f = document.querySelector('[data-studio-frame]')
      const cv = document.querySelector('.studio-canvas')
      return {
        ready: f?.dataset.studioReady,
        state: f?.dataset.studioState,
        opacity: cv ? getComputedStyle(cv).opacity : '0',
        running: window.__asynctStudio?.isRunning?.(),
        frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
        expr: window.__asynctStudio?.getActiveExpression?.(),
      }
    })
    verify(
      pausedInfo.ready === 'true' &&
        pausedInfo.state === 'paused' &&
        pausedInfo.opacity === '1' &&
        pausedInfo.running === false &&
        pausedInfo.expr === 'eyes_closed',
      `studio pause state invalid: ${JSON.stringify(pausedInfo)}`,
    )
    const closedUrl = await sampleCanvas()
    await page.screenshot({ path: `${out}/after-avatar-paused-eyes-closed.png` })

    // Ensure zero continuous rAF ticks while paused
    await page.waitForTimeout(400)
    const framesLater = await page.evaluate(
      () => window.__asynctStudio?.getFrameCount?.() ?? 0,
    )
    verify(
      framesLater === pausedInfo.frames,
      `studio kept ticking while paused (${pausedInfo.frames} -> ${framesLater})`,
    )

    // Switching expression while paused should re-render a single frame cleanly
    await page.locator('[data-expr-btn="surprised"]').click()
    await page.waitForTimeout(150)
    const surprisedUrl = await sampleCanvas()
    const afterSwitch = await page.evaluate(() => ({
      running: window.__asynctStudio?.isRunning?.(),
      frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
      expr: window.__asynctStudio?.getActiveExpression?.(),
    }))
    verify(
      surprisedUrl !== closedUrl &&
        afterSwitch.running === false &&
        afterSwitch.expr === 'surprised' &&
        afterSwitch.frames === pausedInfo.frames + 1,
      `studio paused expr switch failed: ${JSON.stringify(afterSwitch)}`,
    )

    // Resume naturally restarts rAF
    await page.locator('[data-play-btn]').click()
    await page.waitForTimeout(350)
    const resumed = await page.evaluate(() => ({
      running: window.__asynctStudio?.isRunning?.(),
      frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
    }))
    verify(
      resumed.running === true && resumed.frames > afterSwitch.frames,
      `studio resume failed: ${JSON.stringify(resumed)}`,
    )
    await page.close()
    console.log('3. Studio pause & expression retention OK')
  }

  // ---------------------------------------------------------------------------
  // 4. /avatar Accessibility (prefers-reduced-motion + dynamic change + no-JS)
  // ---------------------------------------------------------------------------
  {
    const reduced = await browser.newPage({
      viewport: { width: 1440, height: 810 },
      reducedMotion: 'reduce',
    })
    reduced.on('pageerror', (e) => failures.push('studio-reduced: ' + e.message))
    await reduced.goto(base + '/avatar', { waitUntil: 'networkidle' })
    await reduced.waitForTimeout(300)
    const rInit = await reduced.evaluate(() => ({
      running: window.__asynctStudio?.isRunning?.(),
      state: document.querySelector('[data-studio-frame]')?.dataset.studioState,
      status: document.querySelector('[data-studio-state-label]')?.textContent,
      playPressed: document.querySelector('[data-play-btn]')?.getAttribute('aria-pressed'),
    }))
    verify(
      rInit.running === false &&
        rInit.state === 'paused' &&
        rInit.playPressed === 'false' &&
        rInit.status?.includes('reduced motion'),
      `studio reduced-motion initial failed: ${JSON.stringify(rInit)}`,
    )

    // Explicit user click Resume starts playback even under reduced-motion
    await reduced.locator('[data-play-btn]').click()
    await reduced.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
      timeout: 10000,
    })
    await reduced.waitForTimeout(350)
    const rResumed = await reduced.evaluate(() => ({
      running: window.__asynctStudio?.isRunning?.(),
      frames: window.__asynctStudio?.getFrameCount?.() ?? 0,
    }))
    verify(
      rResumed.running === true && rResumed.frames > 2,
      `studio reduced-motion explicit resume failed: ${JSON.stringify(rResumed)}`,
    )
    await reduced.close()

    // Dynamic OS reduced-motion switch while running
    const dyn = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    await dyn.goto(base + '/avatar', { waitUntil: 'networkidle' })
    await dyn.waitForSelector('[data-studio-frame][data-studio-ready="true"]', {
      timeout: 10000,
    })
    await dyn.emulateMedia({ reducedMotion: 'reduce' })
    await dyn.waitForTimeout(150)
    const dynState = await dyn.evaluate(() => ({
      running: window.__asynctStudio?.isRunning?.(),
      ready: document.querySelector('[data-studio-frame]')?.dataset.studioReady,
    }))
    verify(
      dynState.running === false && dynState.ready === 'true',
      `studio dynamic reduced-motion failed: ${JSON.stringify(dynState)}`,
    )
    await dyn.close()

    // JavaScript disabled fallback
    const noJs = await browser.newPage({
      viewport: { width: 390, height: 844 },
      javaScriptEnabled: false,
    })
    await noJs.goto(base + '/avatar', { waitUntil: 'load' })
    const noJsInfo = await noJs.evaluate(() => {
      const loader = document.querySelector('[data-studio-loader]')
      const img = document.querySelector('.studio-fallback')
      const buttons = [...document.querySelectorAll('.expr-btn, .mode-btn')]
      return {
        loaderHidden: loader ? loader.hasAttribute('hidden') : false,
        imgOk: !!img && img.naturalWidth > 0,
        allDisabled: buttons.length > 0 && buttons.every((b) => b.disabled),
        status: document.querySelector('[data-studio-state-label]')?.textContent,
      }
    })
    verify(
      noJsInfo.loaderHidden && noJsInfo.imgOk && noJsInfo.allDisabled,
      `studio no-JS fallback failed: ${JSON.stringify(noJsInfo)}`,
    )
    await noJs.close()
    console.log('4. Studio accessibility (reduced-motion + no-JS) OK')
  }

  // ---------------------------------------------------------------------------
  // 5. Works CTA visibility, aspect ratio, scroll cue & scroll reset
  // ---------------------------------------------------------------------------
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    page.on('pageerror', (e) => failures.push('works-cta: ' + e.message))
    await page.goto(base + '/works', { waitUntil: 'networkidle' })
    await page.waitForSelector('.ready')

    const workIds = [
      'sabidb',
      'mikanos',
      'monkey-lang',
      'dotfiles',
      'async_vrm',
      'portfolio',
    ]
    for (const id of workIds) {
      await page.locator('#' + id).click()
      await page.waitForSelector(`#panel-${id}:visible`)
      await page.waitForTimeout(80)
      const info = await page.evaluate((wid) => {
        const art = document.querySelector(`#panel-${wid}`)
        const visit = art.querySelector('.visit')
        const img = art.querySelector('.work-media img')
        const ar = art.getBoundingClientRect()
        const vr = visit.getBoundingClientRect()
        let ratioDiff = 0
        if (img && img.naturalWidth > 0 && img.clientHeight > 0) {
          const nat = img.naturalWidth / img.naturalHeight
          const ren = img.clientWidth / img.clientHeight
          ratioDiff = Math.abs(nat - ren)
        }
        return {
          inView: vr.top >= ar.top - 1 && vr.bottom <= ar.bottom + 1,
          scrollTop: art.scrollTop,
          scrollable: art.dataset.scrollable,
          ratioDiff,
          href: visit.getAttribute('href'),
        }
      }, id)
      verify(
        info.inView && info.scrollTop === 0,
        `works ${id} CTA not initially visible: ${JSON.stringify(info)}`,
      )
      verify(
        info.ratioDiff < 0.05,
        `works ${id} media aspect ratio distorted: ${info.ratioDiff}`,
      )
      if (id === 'sabidb') {
        await page.screenshot({ path: `${out}/after-desktop-works-sabidb.png` })
      }
    }

    // Scroll reset on project switch
    await page.locator('#sabidb').click()
    await page.waitForSelector('#panel-sabidb:visible')
    await page.evaluate(() => {
      document.querySelector('#panel-sabidb').scrollTop = 260
    })
    await page.locator('#mikanos').click()
    await page.waitForSelector('#panel-mikanos:visible')
    await page.locator('#sabidb').click()
    await page.waitForSelector('#panel-sabidb:visible')
    const resetTop = await page.evaluate(
      () => document.querySelector('#panel-sabidb').scrollTop,
    )
    verify(resetTop === 0, `works scrollTop did not reset on switch: ${resetTop}`)
    await page.close()
    console.log('5. Works CTA visibility & scroll reset OK')
  }

  // ---------------------------------------------------------------------------
  // 6. Multi-viewport layout audit (7 viewports x 10 pages)
  // ---------------------------------------------------------------------------
  {
    const viewports = [
      [320, 680],
      [375, 812],
      [390, 844],
      [430, 932],
      [768, 1024],
      [1024, 768],
      [1440, 810],
    ]
    const routes = [
      '/',
      '/about',
      '/works',
      '/blog',
      '/blog/how-to-deal-with-mdx',
      '/blog/tag/aws',
      '/avatar',
      '/avatar/chibi',
      '/terms',
      '/404',
    ]
    for (const [width, height] of viewports) {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: width < 761,
      })
      page.on('pageerror', (e) =>
        failures.push(`matrix ${width}x${height}: ${e.message}`),
      )
      let windowTop
      for (const route of routes) {
        const res = await page.goto(base + route, { waitUntil: 'load' })
        if (route !== '/404') {
          verify(
            res && res.status() < 400,
            `matrix ${width}x${height} ${route} status=${res?.status()}`,
          )
        }
        await page.evaluate(() => document.fonts.ready)
        const check = await page.evaluate(() => {
          const overflow =
            document.documentElement.scrollWidth > window.innerWidth + 1
          const header = document.querySelector('header')?.getBoundingClientRect()
          const h1 = document.querySelector('main h1')?.getBoundingClientRect()
          const headerCoversH1 =
            header && h1 ? h1.top < header.bottom - 2 : false
          const win = document.querySelector('main .window').getBoundingClientRect()
          const main = document.querySelector('main').getBoundingClientRect()
          const footer = document.querySelector('footer').getBoundingClientRect()
          return {
            overflow, headerCoversH1, top: win.top,
            above: win.top - main.top - header.height,
            below: main.bottom - win.bottom - footer.height,
          }
        })
        if (width <= 760 || route.startsWith('/blog') || route === '/terms') {
          windowTop ??= check.top
          verify(
            Math.abs(check.top - windowTop) < 1,
            `matrix ${width}x${height} ${route} window top ${check.top}, expected ${windowTop}`,
          )
        } else {
          verify(
            check.above > 0 && Math.abs(check.above - check.below) < 1,
            `matrix ${width}x${height} ${route} gaps ${check.above} / ${check.below}`,
          )
        }
        verify(
          !check.overflow,
          `matrix ${width}x${height} ${route} horizontal overflow`,
        )
        verify(
          !check.headerCoversH1,
          `matrix ${width}x${height} ${route} header covers h1`,
        )

        // Check all 3 About tabs at every viewport
        if (route === '/about') {
          for (const tabName of ['Skills', 'Links', 'History']) {
            const tab = page
              .locator('.about-tabs [role="tab"]')
              .filter({ hasText: tabName })
              .first()
            await tab.click()
            await page.waitForTimeout(60)
            const tabOverflow = await page.evaluate(
              () => document.documentElement.scrollWidth > window.innerWidth + 1,
            )
            verify(
              !tabOverflow,
              `matrix ${width}x${height} /about#${tabName} horizontal overflow`,
            )
          }
        }
      }
      await page.close()
    }
    console.log('6. Multi-viewport layout matrix (7 viewports x 10 pages) OK')
  }

  // Compare the parser-only layout with the interactive one. Blocking module
  // downloads keeps the pre-initialization frame observable even on fast CI.
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const geometry = async (route) => {
      await page.goto(base + route)
      await page.evaluate(() => document.fonts.ready)
      return page.locator('main .window').boundingBox()
    }
    for (const route of ['/about', '/works#mikanos']) {
      await page.route('**/*.js', (request) => request.abort())
      const initial = await geometry(route)
      if (route.startsWith('/works')) {
        verify(await page.locator('#panel-mikanos').isVisible(), 'initial work selection')
      }
      await page.unroute('**/*.js')
      const ready = await geometry(route)
      verify(
        Math.abs(initial.y - ready.y) < 1 && Math.abs(initial.height - ready.height) < 1,
        `${route} shifted while modules loaded: ${initial.height} to ${ready.height}`,
      )
    }
    await page.close()
  }

  assert.deepEqual(failures, [])
  console.log('Phase 3 regression suite passed!')
} finally {
  await browser.close()
}
