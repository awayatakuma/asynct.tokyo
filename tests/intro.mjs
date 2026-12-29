import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('tests/screens', {recursive: true})
const browser = await chromium.launch({channel:'chrome'})
const base = 'http://127.0.0.1:4321'
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: {width, height: width === 390 ? 844 : 720} })
    page.setDefaultTimeout(4500)
    const errors = []
    page.on('pageerror', e=>errors.push(e.message))
    for (const [name, path] of [['terminal','/'],['about','/about']]) {
      await page.goto(base+path, {waitUntil:'domcontentloaded'})
      await page.waitForFunction(()=>document.querySelector('[data-intro="typing"] .typing-cursor'))
      await page.waitForTimeout(360)
      const result = page.locator('[data-result]').first()
      assert.equal(await result.evaluate(el=>getComputedStyle(el).opacity),'0')
      await page.screenshot({path:'tests/screens/'+name+'-typing-'+width+'.png'})
      await page.waitForFunction(()=>document.querySelector('[data-intro="enter"]'))
      await page.waitForFunction(()=>!document.querySelector('[data-intro="enter"]'))
      assert.equal(await result.evaluate(el=>getComputedStyle(el).opacity),'1')
      if (name === 'terminal') {
        await page.locator('[data-term-avatar-stage]').click()
        await page.waitForTimeout(1350)
        await page.locator('[data-term-avatar-stage]').click({clickCount:4})
        await page.waitForTimeout(1850)
        assert.doesNotMatch(await page.locator('[data-term-expr]').innerText(),/neutral/)
        await page.waitForTimeout(1350)
        assert.match(await page.locator('[data-term-expr]').innerText(),/neutral/)
        assert.equal(await page.evaluate(()=>window.__asynctLabAvatar.getActiveExpression()),'neutral')
      } else {
        await page.locator('#tab-links').click()
        await page.waitForFunction(()=>document.querySelector('#links [data-view="links"]').parentElement.dataset.intro==='typing')
        await page.waitForFunction(()=>document.querySelector('#links [data-view="contact"]').parentElement.dataset.intro==='typing')
        await page.waitForFunction(()=>!document.querySelector('#links [data-intro]'))
        // Switching back to a previously viewed tab should also replay the typing intro
        await page.locator('#tab-history').click()
        await page.waitForFunction(()=>document.querySelector('#history [data-view="history"]').parentElement.dataset.intro==='typing')
        await page.waitForFunction(()=>!document.querySelector('#history [data-intro]'))
      }
    }
    await page.goto(base+'/',{waitUntil:'domcontentloaded'})
    await page.locator('[data-term-chip="chibi summon"]').click()
    assert.equal(await page.locator('[data-intro]').count(),0)
    await page.locator('.term-run-btn').click()
    await page.waitForTimeout(1200)
    const actor = await page.locator('[data-pet-actor]').boundingBox()
    assert.ok(Math.abs(width-actor.x-actor.width-(width>760?14:8))<2)
    await page.screenshot({path:'tests/screens/right-'+width+'.png'})
    assert.deepEqual(errors,[])
    await page.close()
    console.log(width,'OK')
  }
  for (const opts of [{reducedMotion:'reduce'}, {javaScriptEnabled:false}]) {
    const page = await browser.newPage(opts)
    for (const path of ['/','/about']) {
      await page.goto(base+path)
      assert.equal(await page.locator('[data-result]').first().evaluate(el=>getComputedStyle(el).opacity),'1')
    }
    await page.close()
  }
  console.log('Reduced motion and no JS OK')
} finally {await browser.close()}
