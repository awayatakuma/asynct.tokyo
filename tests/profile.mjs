import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const base = 'http://127.0.0.1:4321'
const out = 'tests/screens/' + (process.argv[2] || 'profile')
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const failures = []
function verify(ok, label) {
  if (!ok) failures.push(label)
}
try {
  for (const [width, height] of [
    [1440, 810],
    [390, 844],
    [320, 680],
    [768, 900],
    [1024, 768],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 761,
    })
    p.on('pageerror', (e) => failures.push(e.message))
    p.on('response', (r) => {
      if (r.status() >= 400) failures.push(r.url())
    })
    p.setDefaultTimeout(3500)
    const shot = async (label) => {
      await p.evaluate(() => document.fonts.ready)
      const overflow = await p.evaluate(() =>
        [...document.querySelectorAll('main,main *')]
          .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
          .map((e) => e.tagName + '.' + e.className)
          .slice(0, 6),
      )
      if (overflow.length) console.log(width, label, 'check widths', overflow)
      verify(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        width + ' ' + label + ' overflow',
      )
      await p.screenshot({
        path: out + '/' + width + '-' + label + '.png',
      })
    }
    await p.goto(base + '/')
    await p.waitForSelector('main img')
    verify(
      await p
        .locator('main img')
        .first()
        .evaluate((e) => e.naturalWidth > 0),
      'image missing',
    )
    await shot('home')
    if (width === 1440 || width === 390) {
      const motion = () =>
        p.evaluate(
          () =>
            document
              .querySelector('.scenery')
              .getAnimations({ subtree: true })
              .filter((a) => a.playState === 'running').length,
        )
      const toggle = p.locator('.water-toggle')
      verify((await motion()) > 0, 'water animation not running')
      await toggle.press('Enter')
      await p.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(true)),
            ),
          ),
      )
      verify((await motion()) === 0, 'toggle did not pause')
      await p.reload()
      verify((await motion()) === 0, 'pause not remembered')
      await toggle.press('Space')
      await p.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(true)),
            ),
          ),
      )
      verify((await motion()) > 0, 'toggle did not resume')
      await p.emulateMedia({ reducedMotion: 'reduce' })
      await p.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(true)),
            ),
          ),
      )
      verify((await motion()) === 0, 'system reduce setting not honored')
      await p.emulateMedia({ reducedMotion: 'no-preference' })
    }
    for (const path of ['/works', '/about'])
      verify(
        (await p.locator('nav.shortcuts a[href="' + path + '"]').count()) > 0,
        'nav ' + path,
      )
    await p.locator('nav.shortcuts a[href="/about"]').first().click()
    await p.waitForURL(/\/about\/?$/)
    await shot('about')
    const tab = (name) =>
      p.getByText(name, { exact: true }).filter({ visible: true }).first()
    for (const [label, expected] of [
      ['Skills', 'TOEIC'],
      ['Links', '[at]'],
      ['History', 'Osaka University'],
    ]) {
      const trigger = tab(label)
      if (width < 761) await trigger.tap()
      else await trigger.click()
      await p.waitForTimeout(120)
      verify(
        (await p.locator('main').innerText()).includes(expected),
        width + ' ' + label + ' missing ' + expected,
      )
      if (width === 390 || width === 1440) await shot(label)
      const hash = new URL(p.url()).hash
      if (hash) {
        await p.reload()
        verify(
          (await p.locator('main').innerText()).includes(expected),
          'reload ' + label,
        )
      }
    }
    await p.goBack()
    verify(
      (await p.locator('main').innerText()).includes('[at]'),
      'Back to Links',
    )
    await p.goForward()
    verify(
      (await p.locator('main').innerText()).includes('Osaka'),
      'Forward to History',
    )
    await p.locator('header .brand').click()
    await p.waitForURL(base + '/')
    await p.locator('nav.shortcuts a[href="/works"]').first().click()
    await p.waitForSelector('#sabidb')
    await p.close()
    console.log('tested', width)
  }
  const noJS = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 680 },
  })
  await noJS.goto(base + '/about')
  const body = await noJS.locator('main').innerText()
  for (const term of ['Osaka', 'TOEIC', '[at]'])
    verify(body.includes(term), 'no JS ' + term)
  const reduced = await browser.newPage({ reducedMotion: 'reduce' })
  await reduced.goto(base + '/')
  verify(
    await reduced.evaluate(() =>
      document
        .querySelector('.scenery')
        .getAnimations({ subtree: true })
        .every((a) => a.playState !== 'running'),
    ),
    'motion preference',
  )
  assert.deepEqual(failures, [])
  console.log('All checks passed')
} finally {
  await browser.close()
}
