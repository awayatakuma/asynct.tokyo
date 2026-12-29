import '../styles/command-intro.css'

// Keep the server-rendered command and its syntax colors in place. A transparent
// suffix reserves the final line breaks while the cursor moves across tokens.
export function playCommandIntro(container: HTMLElement): () => void {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const commands = Array.from(container.querySelectorAll<HTMLElement>('[data-intro="pending"]'))
  if (!commands.length) return () => {}

  for (const command of commands) {
    command.dataset.intro = 'queued'
    command.setAttribute('aria-busy', 'true')
  }
  const events = new AbortController()
  let frame = 0
  let restore: (() => void) | undefined
  const finish = () => {
    cancelAnimationFrame(frame)
    events.abort()
    restore?.()
    for (const command of commands) {
      delete command.dataset.intro
      command.removeAttribute('aria-busy')
    }
  }
  if (motion.matches) {
    finish()
    return () => {}
  }
  const opts = { signal: events.signal, capture: true }
  for (const action of ['pointerdown', 'keydown', 'input', 'submit', 'focusin', 'click']) {
    container.addEventListener(action, finish, opts)
  }
  window.addEventListener('pagehide', finish, opts)
  motion.addEventListener('change', finish, opts)

  const run = (index: number) => {
    const command = commands[index]
    if (!command) return finish()
    const text = command.querySelector<HTMLElement>('[data-typed] code, span[data-typed]')
    if (!text) return finish()
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    while (walker.nextNode()) nodes.push(walker.currentNode as Text)
    let length = 0
    const tokens = nodes.map(node => {
      const value = node.data
      const start = length
      length += value.length
      const suffix = document.createElement('span')
      suffix.className = 'typing-tail'
      node.after(suffix)
      return { node, value, start, suffix }
    })
    restore = () => {
      for (const { node, value, suffix } of tokens) {
        node.data = value
        suffix.remove()
      }
      delete command.dataset.intro
      command.removeAttribute('aria-busy')
    }
    const duration = length <= 8 ? 620 : Math.min(860, length * 12)
    const startTime = performance.now() + 100
    let previous = -1
    const tick = (time: number) => {
      const elapsed = time - startTime
      const count = Math.max(0, Math.min(length, Math.floor(length * elapsed / duration)))
      if (count !== previous) {
        previous = count
        command.dataset.intro = 'typing'
        for (const { node, value, start, suffix } of tokens) {
          const n = Math.max(0, count - start)
          if (node.length !== Math.min(n, value.length)) node.data = value.slice(0, n)
          if (suffix.textContent !== value.slice(n)) suffix.textContent = value.slice(n)
          suffix.classList.toggle('typing-cursor', n < value.length && count >= start ||
            count === length && start + value.length === length)
        }
      }
      if (elapsed >= duration + 130 && command.dataset.intro !== 'enter') command.dataset.intro = 'enter'
      if (elapsed >= duration + 330) {
        restore?.()
        restore = undefined
        run(index + 1)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    tick(performance.now())
  }
  run(0)
  return finish
}
