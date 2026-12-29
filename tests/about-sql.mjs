import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('tests/screens', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [1280, 768, 390, 320]) {
    const page = await browser.newPage({viewport:{width,height:width === 1280 ? 720 : 844}})
    page.setDefaultTimeout(4000)
    await page.goto('http://127.0.0.1:4321/about')
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('.github-btn').count(),0)
    await page.locator('[data-avatar-live="true"]').waitFor()
    await page.locator('.portrait-stage').click()
    assert.equal(await page.evaluate(() => window.__asynctAvatar.getActiveGesture()),null)
    assert.match(await page.locator('.query-identity').innerText(), /@awayatakuma/)
    const baseWin = await page.locator('.window').boundingBox()
    for (const [key, count] of [['history',6], ['skills',8], ['links',4]]) {
      await page.locator('#tab-'+key).click()
      const panel = page.locator('#'+key)
      assert.ok(await panel.isVisible())
      const tabWin = await page.locator('.window').boundingBox()
      assert.ok(
        Math.abs(tabWin.width - baseWin.width) < 1 &&
          Math.abs(tabWin.height - baseWin.height) < 1 &&
          Math.abs(tabWin.y - baseWin.y) < 1,
        `${width} ${key}: about window resized (${JSON.stringify(baseWin)} -> ${JSON.stringify(tabWin)})`,
      )
      if (key === 'links') {
        const contact = panel.locator('[data-view="contact"]')
        assert.match(await contact.innerText(), /\[at\]/)
        assert.match(await panel.innerText(), /FROM profile.contact/)
      }
      const view = panel.locator('.query-view').first()
      assert.equal(await view.locator('tbody tr').count(),count)
      const query = view.locator('.query-text')
      assert.ok((await query.innerText()).includes('FROM profile.'+key))
      assert.ok(await query.locator('span[style]').count() > 2)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.ok(await panel.locator('table').evaluateAll(tables => tables.every(t => t.scrollWidth <= t.clientWidth+2)))
      await panel.locator('[data-intro]').first().waitFor({state:'detached'})
      await page.screenshot({path:'tests/screens/query-'+width+'-'+key+'.png',fullPage:true})
    }
    await page.close()
    console.log(width, 'OK')
  }
} finally { await browser.close() }
