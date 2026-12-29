import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 720 },
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    })
    page.setDefaultTimeout(5000)
    await page.clock.install()
    await page.goto('http://127.0.0.1:4321/')
    await page.locator('[data-term-log][data-intro]').waitFor({state: 'detached'})
    const idle = page.locator('[data-guide-event="idle"]')
    const input = page.locator('[data-term-input]')
    await page.clock.fastForward(14000)
    assert.equal(await idle.count(), 0)
    await page.clock.fastForward(6100)
    assert.equal(await idle.count(), 1)
    assert.match(await idle.getAttribute('data-guide-category'), /^(greeting|tip)$/)
    await page.clock.fastForward(60000)
    assert.equal(await idle.count(), 1)
    assert.ok((await idle.locator('span').innerText()).length > 0)
    await input.fill('hel')
    await page.clock.fastForward(25000)
    assert.equal(await idle.count(), 1)
    assert.equal(await input.inputValue(), 'hel')
    await input.fill('')
    await page.clock.fastForward(15000)
    await input.press('ArrowLeft')
    await page.clock.fastForward(6000)
    assert.equal(await idle.count(), 1)
    await page.clock.fastForward(14100)
    assert.equal(await idle.count(), 2)
    assert.equal(await input.evaluate(el => document.activeElement === el), true)
    console.log(width, 'OK')
    await page.close()
  }
} finally {
  await browser.close()
}
