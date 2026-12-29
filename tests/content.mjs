import { readFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { load } from 'cheerio'

const about = load(readFileSync('dist/about/index.html', 'utf8'))
const text = about('main').text().replace(/\s+/g, ' ')
const labels = [
  'Amazon Web Services',
  'Tokyo Robotics',
  'Consumer Affairs Agency',
  'Osaka University',
  'TOEIC',
  '905',
  'Applied Information Technology',
  'Database Specialist',
  'ORACLE MASTER Silver',
  'ORACLE MASTER Gold',
  'Associate',
  'Professional',
  'AtCoder',
  '1095',
  '[at]',
]
const missing = labels.filter(
  (label) => !text.toLowerCase().includes(label.toLowerCase()),
)
const expectedLinks = [
  'https://scrapbox.io/asynctp-favs/',
  'https://scrapbox.io/awayatakuma-biz-notes/',
  'https://note.com/asynctp/',
  'https://b.hatena.ne.jp/asynctp/bookmark',
]
for (const link of expectedLinks) {
  if (
    !about('main a')
      .toArray()
      .some((a) => about(a).attr('href') === link)
  )
    missing.push(link)
}
if (
  !about('a')
    .toArray()
    .some((a) => about(a).attr('href') === 'https://github.com/awayatakuma')
) {
  missing.push('https://github.com/awayatakuma')
}
for (const path of ['', 'about/', 'works/']) {
  const $ = load(readFileSync('dist/' + path + 'index.html', 'utf8'))
  for (const href of ['/', '/works', '/about']) {
    if (!$('nav a[href="' + href + '"]').length)
      missing.push(path + ' missing ' + href)
  }
}
assert.deepEqual(missing, [])
const top = load(readFileSync('dist/index.html', 'utf8'))
assert.equal(top('h1').text().trim(), 'terminal.exe')
assert.equal(top('.term-brand').text().trim(), about('.about-name').text().trim())
assert.equal(about('.about-name').text().trim(), 'asynct')
assert.equal(about('main section.window').attr('aria-label'), 'profile.exe')
assert.equal(top('[data-term-input]').length, 1)
assert.equal(
  top('[data-lab-nav], [data-pet-toggle], [data-pet-pause], [data-pet-close]').length,
  0,
)
assert.equal(existsSync('dist/welcome/index.html'), false)
assert.equal(existsSync('dist/terminal/index.html'), false)
console.log('About data and internal navigation OK')
