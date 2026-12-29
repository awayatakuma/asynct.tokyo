import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({channel:'chrome'})
const base = 'http://127.0.0.1:4321'
try {
 for (const width of [1440, 768, 390, 320]) {
  const page = await browser.newPage({viewport:{width,height:width===320?680:844}})
  page.setDefaultTimeout(4500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'/avatar')
  await page.locator('.studio-switch a[href="/avatar/chibi"]').click()
  const stage = page.locator('[data-chibi-preview]')
  await stage.waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({path:'tests/screens/studio-'+width+'.png'})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  const label = page.locator('[data-preview-label]')
  await stage.click()
  assert.equal(await label.innerText(),'jumping')
  await stage.click({clickCount:4})
  assert.equal(await label.innerText(),'angry')
  await page.locator('[data-pet-motion-btn="waving"]').click()
  assert.equal(await label.innerText(),'waving')
  await page.locator('[data-pet-look-btn="4"]').click()
  assert.equal(await label.innerText(),'look')
  await page.locator('[data-pet-reaction-btn="smile"]').click()
  assert.equal(await label.innerText(),'smile')
  await page.locator('[data-preview-pause]').click()
  assert.equal(await stage.getAttribute('data-chibi-paused'),'true')
  assert.equal(await page.locator('[data-pet-actor]').isVisible(),false)
  await page.locator('.studio-switch a[href="/avatar"]').click()
  await page.locator('[data-studio-frame]').waitFor()
  assert.deepEqual(errors,[])
  console.log(width,'OK')
  await page.close()
 }
} finally {await browser.close()}
