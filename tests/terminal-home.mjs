import { chibiLines } from '../src/lib/pet/pet-dialogue.ts'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

mkdirSync('tests/screens', { recursive: true })
const base = 'http://127.0.0.1:4321'
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  for (const [width, height] of [[1440,810], [1280,720], [768,1024], [390,844], [320,680]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 761 })
    page.setDefaultTimeout(4500)
    page.on('pageerror', e => { console.error(e.message); errors.push(e.message) })
    await page.goto(base + '/?scene=' + (width === 1440 || width === 390 ? 'night' : 'day'))
    const log = page.locator('[data-term-log]')
    const input = page.locator('[data-term-input]')
    const run = page.locator('.term-run-btn')
    const actor = page.locator('[data-pet-actor]')
    const command = async cmd => {
      await input.fill(cmd)
      await run.click()
    }
    await page.waitForFunction(() => document.querySelector('[data-term-log]')?.innerText.includes('asynct'))
    await page.evaluate(() => document.fonts.ready)
    await page.locator('[data-term-log][data-intro]').waitFor({state:'detached'})
    assert.match(await log.innerText(), /whoami/i)
    assert.equal(await page.locator('[data-pet-toggle],[data-pet-close],[data-pet-pause]').count(),0)
    const box = await run.boundingBox()
    const foot = await page.locator(width < 761 ? '.shortcuts' : 'footer').boundingBox()
    if (box.y + box.height > foot.y) errors.push(width + ': Run hidden')
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) errors.push(width + ': overflow')
    await page.screenshot({ path: 'tests/screens/terminal-' + width + '.png' })
    assert.equal(await page.locator('[data-term-bubble],[data-term-mode-toggle]').count(),0)
    const chibi = page.locator('[data-term-chibi-stage]')
    assert.equal(await chibi.isVisible(), false)
    const voice = log.locator('.kind-voice').last()
    const stage = page.locator('[data-term-avatar-stage]')
    const expression = page.locator('[data-term-expr]')
    const face = await expression.innerText()
    await page.locator('[data-term-chip="help"]').click()
    await page.waitForFunction(() => document.querySelector('[data-term-log]')?.innerText.includes('Available Commands'))
    assert.equal(await expression.innerText(), face)
    assert.equal(await voice.count(), 0)
    await command('talk')
    assert.equal(await expression.innerText(), face)
    assert.equal(await voice.getAttribute('data-guide-event'), 'tap')
    await stage.click()
    assert.equal(await voice.getAttribute('data-guide-event'), 'tap')
    await stage.click({ clickCount: 4 })
    assert.equal(await voice.getAttribute('data-guide-event'), 'poke_more')
    const winBefore = await page.locator('.window').boundingBox()
    const summon = page.locator('[data-term-chip="chibi summon"]')
    await summon.click()
    // Should animate typing into the input and then auto-press Enter to summon
    await page.waitForFunction(() => {
      const f = document.querySelector('[data-term-form]')
      return f?.dataset.typing === 'typing' || f?.dataset.typing === 'enter'
    })
    await actor.waitFor()
    assert.equal(await input.inputValue(), '')
    const winAfterSummon = await page.locator('.window').boundingBox()
    assert.ok(
      Math.abs(winAfterSummon.x - winBefore.x) < 1 &&
        Math.abs(winAfterSummon.y - winBefore.y) < 1 &&
        Math.abs(winAfterSummon.width - winBefore.width) < 1 &&
        Math.abs(winAfterSummon.height - winBefore.height) < 1,
      `${width}: window moved on chibi summon (${JSON.stringify(winBefore)} -> ${JSON.stringify(winAfterSummon)})`,
    )
    assert.equal(await chibi.count(),0)
    assert.ok(await stage.isVisible())
    assert.equal(await page.locator('[data-term-root]').getAttribute('data-avatar-mode'),'2.5d')
    const ground = await page.locator(width < 761 ? '.shortcuts' : 'footer').boundingBox()
    const pet = await actor.boundingBox()
    const chips = await page.locator('.term-chips').boundingBox()
    assert.ok(Math.abs(pet.y + pet.height - ground.y) < 1, width + ': pet ground')
    assert.ok(chips.y + chips.height <= pet.y, width + ': pet overlaps chips')
    await page.locator('[data-pet-bubble]').waitFor({ state: 'visible', timeout: 2500 })
    const scene = await page.locator('html').getAttribute('data-scene')
    assert.ok(chibiLines[scene].includes(await page.locator('[data-pet-bubble]').innerText()))
    if (width === 1440 || width === 390) {
      const ratio = () => page.evaluate(() => window.__asynctPet.getState().xRatio)
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('asynctos:pet')).xRatio)
      for (let i=0; i<3; i++) await command('pet summon')
      await page.waitForTimeout(2200)
      assert.ok(Math.abs(await ratio() - saved)<0.001, 'Repeated summon must land at the saved position')
      const x = (await actor.boundingBox()).x
      await command('chibi summon')
      assert.ok(await stage.isVisible())
      assert.ok(await actor.isVisible())
      assert.equal(await chibi.count(), 0)
      await page.locator('[data-pet-hitbox]').click()
      await page.waitForTimeout(630)
      for(let i=0;i<4;i++) await page.locator('[data-pet-hitbox]').click()
      assert.equal((await actor.boundingBox()).x,x)
      await page.keyboard.press('Escape')
      assert.ok(await actor.isVisible())
    }
    await page.locator('[data-term-chip="chibi bye"]').click()
    await actor.waitFor({state:'hidden'})
    const winAfterBye = await page.locator('.window').boundingBox()
    assert.ok(
      Math.abs(winAfterBye.x - winBefore.x) < 1 &&
        Math.abs(winAfterBye.y - winBefore.y) < 1 &&
        Math.abs(winAfterBye.width - winBefore.width) < 1 &&
        Math.abs(winAfterBye.height - winBefore.height) < 1,
      `${width}: window moved on chibi bye (${JSON.stringify(winBefore)} -> ${JSON.stringify(winAfterBye)})`,
    )
    if (width === 1440) {
      await command('theme day')
      await page.goto(base + '/about')
      assert.equal(await page.evaluate(() => document.documentElement.dataset.scene), 'day')
      await page.goto(base + '/works')
      assert.equal(await page.evaluate(() => document.documentElement.dataset.scene), 'day')
      await page.reload()
      assert.equal(await page.evaluate(() => sessionStorage.getItem('asynctos:scene')), null)
      await page.goto(base + '/')
      await command('theme night')
      await page.goto(base + '/about')
      assert.equal(await page.evaluate(() => document.documentElement.dataset.scene), 'night')
      await page.goto(base + '/')
      await command('theme auto')
      assert.equal(await page.evaluate(() => sessionStorage.getItem('asynctos:scene')), null)
    }
    await page.close()
    console.log(width, 'OK')
  }
  assert.deepEqual(errors, [])
} finally { await browser.close() }
