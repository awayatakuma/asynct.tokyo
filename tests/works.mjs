import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const url = 'http://127.0.0.1:4321/works'
const dest = 'tests/screens/' + (process.argv[2] || 'final')
mkdirSync(dest, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const failures = []
try {
  for (const [width, height] of [
    [1440, 810],
    [390, 844],
    [320, 680],
    [768, 900],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 761,
    })
    p.setDefaultTimeout(4500)
    p.on('pageerror', (e) => failures.push(e.message))
    p.on('response', (r) => {
      if (r.status() >= 400) failures.push(r.url())
    })
    await p.goto(url)
    await p.waitForSelector('.ready')
    await p.evaluate(() => document.fonts.ready)
    const shot = async (name) =>
      p.screenshot({
        path: dest + '/' + width + '-' + name + '.png',
        fullPage: false,
      })
    const active = async (id) => {
      await p.waitForSelector('#panel-' + id + ':visible')
      assert.equal(await p.locator('article:visible').count(), 1)
      assert.equal(
        await p.locator('.pick[aria-expanded=true]').getAttribute('id'),
        id,
      )
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'overflow ' + width + ' ' + id,
      )
    }
    await active('sabidb')
    await shot('sabidb')
    if (width < 761) {
      await p.locator('#sabidb').tap()
      assert.equal(await p.locator('article:visible').count(), 0)
      await shot('list')
      await p.locator('#sabidb').tap()
      await active('sabidb')
    }
    const vrm = p.locator('#async_vrm')
    if (width < 761) await vrm.tap()
    else await vrm.click()
    await active('async_vrm')
    assert.match(
      await p.locator('article:visible .visit').innerText(),
      /VRoid Hub/,
    )
    await p.locator('#portfolio').click()
    await active('portfolio')
    await p.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    )
    if (width < 761) {
      const link = await p.locator('article:visible .visit').boundingBox()
      assert(
        link.y + link.height < (await p.locator('.shortcuts').boundingBox()).y,
      )
    }
    await shot('portfolio')
    await p.goBack()
    await active('async_vrm')
    await p.goForward()
    await active('portfolio')
    await p.reload()
    await active('portfolio')
    await p.goto(url + '#monkey-lang')
    await active('monkey-lang')
    await p.locator('#monkey-lang').press('ArrowDown')
    await active('dotfiles')
    await p.locator('#dotfiles').press('Home')
    await active('sabidb')
    await p.locator('#mikanos').press('Enter')
    await active('mikanos')
    await p.goto(url + '#asynct(VRM)')
    await active('async_vrm')
    if (width >= 761) {
      await p.locator('.toolbar a').nth(1).click()
      await active('portfolio')
    }
    for (const id of [
      'sabidb',
      'mikanos',
      'monkey-lang',
      'dotfiles',
      'async_vrm',
      'portfolio',
    ]) {
      await p.goto(url + '#' + id)
      await p.reload()
      await active(id)
      const rect = await p.locator('article:visible .visit').boundingBox()
      if (width < 761)
        assert(
          rect.y + rect.height < height - 74,
          'deep link hidden ' + width + ' ' + id,
        )
    }
    await p.close()
    console.log(width, 'OK')
  }
  const p = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 640 },
  })
  await p.goto(url + '#portfolio')
  assert.equal(await p.locator('article:visible .visit').count(), 6)
  assert.equal(await p.locator('article:visible p').count(), 6)
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  )
  assert.deepEqual(failures, [])
  console.log('no JS OK')
} finally {
  await browser.close()
}
