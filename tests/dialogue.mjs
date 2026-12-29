import assert from 'node:assert/strict'
import { createDialoguePicker, dialogue } from '../src/lib/lab/terminal-dialogue.ts'
import { chibiLines, createChibiPicker } from '../src/lib/pet/pet-dialogue.ts'

const lines = Object.values(dialogue).flat().map(cue => cue.text)
assert.equal(new Set(lines).size, lines.length)
assert.ok(lines.every(text => text.length <= 65))
const tiny = Object.values(chibiLines).flat()
assert.equal(new Set(tiny).size, tiny.length)
assert.ok(tiny.every(text => text.length <= 15))

for (let i = 0; i < 100; i++) {
  const idle = createDialoguePicker(() => i / 100)
  const cue = idle.pick('idle', { scene: 'night', chibiActive: false })
  assert.equal(cue.category, i < 80 ? 'greeting' : 'tip')
}

for (const scene of ['day', 'night']) {
  for (const chibiActive of [false, true]) {
    const context = { scene, chibiActive }
    let roll = 0
    const picker = createDialoguePicker(() => roll)
    const totals = {}
    const recent = []
    for (let i = 0; i < 100; i++) {
      roll = i / 100
      const { category, text } = picker.pick('tap', context)
      totals[category] = (totals[category] ?? 0) + 1
      assert.ok(!recent.includes(text))
      recent.push(text)
      if (recent.length > 5) recent.shift()
    }
    assert.deepEqual(totals, {
      normal: chibiActive ? 45 : 53, tech: 25, [scene]: 20,
      ...(chibiActive ? { chibi: 8 } : {}), rare: 2,
    })
  }
}

for (const [category, pool] of Object.entries(dialogue)) {
  assert.ok(pool.length >= 6, category)
}
const picker = createDialoguePicker(() => 0.94)
for (const active of [false, true, false]) {
  const ctx = { chibiActive: active, scene: 'night' }
  assert.equal(picker.pick('tap', ctx).category, active ? 'chibi' : 'normal')
  for (const event of ['poke', 'poke_more']) {
    const seen = new Set()
    for (let i = 0; i < 6; i++) {
      const cue = picker.pick(event, ctx)
      assert.equal(cue.category, event)
      seen.add(cue.text)
    }
    assert.equal(seen.size, 6)
  }
}

for (const [event, pool] of Object.entries(chibiLines)) {
  const pick = createChibiPicker(() => event === 'rare' ? 0 : 0.02)
  const recent = []
  for (let i = 0; i < 20; i++) {
    const text = pick(event === 'rare' ? 'tap' : event)
    assert.ok(pool.includes(text))
    assert.ok(!recent.includes(text))
    recent.push(text)
    if (recent.length >= pool.length) recent.shift()
  }
}
console.log('Dialogue OK', { asynct: lines.length, chibi: tiny.length })
