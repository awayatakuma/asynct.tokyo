export const chibiLines = {
  day: ['Hi!', 'Online!', 'Ta-da!'],
  night: ['Evening!', 'Zzz... huh?', 'Night shift!'],
  tap: ['Boop!', 'Hop!', 'Whee!', 'Boing!', 'Again?', 'Ping!'],
  rare: ['sudo nap', 'malloc!'],
  angry: ['Hey!', 'Hmph!', 'Too much!', 'Easy!'],
  lift: ['Waaah!', 'Up we go!', 'Airborne!'],
  land: ['Landed!', 'Phew.', "I'm okay!"],
  pat: ['Thanks!', 'Hehe.', 'Yay!'],
  bye: ['Bye!', 'Logging off.', 'See ya!'],
}

export function createChibiPicker(random = Math.random) {
  const recent: string[] = []
  return (event: Exclude<keyof typeof chibiLines, 'rare'>) => {
    const pool = chibiLines[event === 'tap' && random() < 0.02 ? 'rare' : event]
    const choices = pool.filter(text => !recent.includes(text))
    // Small pools can run out. Reuse the oldest matching line first.
    const text = choices.length
      ? choices[Math.floor(random() * choices.length)]
      : recent.find(text => pool.includes(text))!
    const previous = recent.indexOf(text)
    if (previous >= 0) recent.splice(previous, 1)
    recent.push(text)
    if (recent.length > 5) recent.shift()
    return text
  }
}

export const pickChibiLine = createChibiPicker()
