import * as script   from './script.ts'
import type { Tape } from './tty.ts'

/**
 * The cells a ledger row's chip takes with the space either side of it, where
 * each later row of the ledger opens.
 */
const INDENT = 14
/**
 * The chip a ledger row opens on: `word` set bold in the ink and on the
 * ground `pen` names.
 */
const chip = (word: string, pen: string): string => `\u001B[${pen}m ${word.padEnd(10)}\u001B[0m`

/**
 * The SGR setting a 24-bit foreground of `rgb`.
 */
const fg = (rgb: readonly number[]): string => `\u001B[38;2;${rgb.join(';')}m`

/**
 * The session the setup script prints in a terminal `cols` columns wide, 80
 * unless given, run as
 * `curl -fsSL https://tidemark.fyi/start | sh -s -- --replay tag` on a Mac:
 * its heading ruled in the tide, the seven-segment strip redrawn in place as
 * each step runs, the running segment's crest shimmering and its command
 * quiet beneath, a ledger row on a chip as each step finishes, gh's login, a
 * crest sweeping the finished strip, and the Ready block, the addresses it
 * serves, and the verdict.
 */
export class Session {
  readonly cols   : number
  readonly ink    : script.Inks
  readonly pace   : script.Tempo
  readonly scheme : 'dark' | 'light'
  readonly steps  : readonly script.Phase[]
  readonly tag    : string
  #at     = 0
  #region = 0
  #span   : number
  #tape   : [number, string][] = []
  #tick   = 0
  #total  : number

  constructor(scheme: 'dark' | 'light', tag: string, cols = script.COLS, pace: script.Tempo = script.TEMPO) {
    const { mise } = script.TOOLS
    this.cols   = cols
    this.#span  = Math.floor((cols - 7) / 7)
    this.#total = this.#span * 7
    this.ink    = script.PALETTES[scheme]
    this.pace   = pace
    this.scheme = scheme
    this.tag    = tag
    this.steps  = [...script.PHASES, {
      detail : 'the release and its rebuild',
      label  : 'Replay',
      name   : `Replay ${tag}`,
      shows  : [`${mise} -C /Users/you/tidemark replay --no-serve ${tag}`],
      took   : '9m 4s',
      word   : 'PASSED'
    }]
  }

  /**
   * What the session prints, each redraw but the last of each step and the
   * closing sweep left out where `still`.
   */
  tape(still = false): Tape {
    this.#tape   = []
    this.#at     = 0
    this.#region = 0
    this.#tick   = 0
    this.#opening()
    for (const at of this.steps.keys()) this.#step(at, still)
    this.#closing(still)
    return this.#tape
  }

  /**
   * Prints the Ready block, the addresses the replay serves, the next
   * commands, and the verdict, after a crest sweeps the finished strip unless
   * `still`.
   */
  #closing(still: boolean): void {
    const { ink, pace } = this
    if (!still) for (let sweep = -2; sweep <= this.#total + 2; sweep += 2) this.#redraw(7, '', sweep, pace.sweep)
    this.#put(`${this.#strip(7, '', null)}\r\n\r\n`, pace.sweep)
    const ready = chip('READY', '1;38;2;248;248;246;48;2;80;105;173')
    const took  = `\u001B[${ink.ink}m11m 27s\u001B[0m`
    this.#put(` ${ready}  \u001B[1mSet up and replayed\u001B[0m  in ${took}\r\n`, pace.each * 3)
    for (const [side, port] of [['Release', 4173], ['Rebuild', 4174]] as const) {
      const link = `\u001B[4;38;2;${ink.head}mhttp://127.0.0.1:${port}/\u001B[0m`
      this.#put(`   \u001B[1;38;2;${ink.head}m${side.padStart(9)}\u001B[0m  ${link}\r\n`, pace.row / 4)
    }
    const next = this.#next('Open a new terminal first, so the shell activates mise.',
      "Serve the release's site beside its rebuild with:", `mise -C ~/tidemark replay ${this.tag}`)
    this.#put(`${next}\r\n`, pace.row / 4)
    this.#put(`Replay of ${this.tag} passed\r\n\u001B[?25hyou@Mac ~ % `, pace.row / 4)
  }

  /**
   * The SGR the strip's cell `cell` takes `near` cells from a crest: the
   * crest's own color on it, halfway to it beside it, and the tide elsewhere.
   */
  #crested(cell: number, near: number): string {
    const base  = this.#tide(cell)
    const crest = base.map(value => this.scheme === 'light'
      ? Math.trunc(value * 58 / 100)
      : Math.trunc(value + (255 - value) * 55 / 100))
    if (near === 0) return fg(crest)
    if (Math.abs(near) === 1) return fg(base.map((value, rgb) => Math.trunc((value + crest[rgb]!) / 2)))
    return fg(base)
  }

  /**
   * The bytes erasing every row the strip took when last drawn.
   */
  #erase(): string {
    const rows   = this.#region
    this.#region = 0
    return rows ? `\r\u001B[2K${'\u001B[1A\u001B[2K'.repeat(rows - 1)}` : ''
  }

  /**
   * The rows of the Next chip, each line of `lines` on a row of its own.
   */
  #next(...lines: readonly string[]): string {
    const lead = ` ${chip('NEXT', this.ink.guide)}  `
    return lines.flatMap((line, row) => this.#rowed(row ? ' '.repeat(INDENT) : lead, INDENT, line))
      .join('\r\n')
  }

  /**
   * Prints the typed command and the heading ruled in the tide.
   */
  #opening(): void {
    const { ink, pace, tag } = this
    const words              = `set up this Mac, then replay ${tag}`
    const rest               = this.cols - 13 - words.length
    const rule               = Array.from({ length: rest }, (_, cell) =>
      `${fg(this.#tide(Math.trunc(cell * this.#total / rest)))}─`)
    this.#put(`you@Mac ~ % curl -fsSL https://tidemark.fyi/start | sh -s -- --replay ${tag}\r\n`)
    this.#put(`\u001B[?25l\r\n \u001B[1;38;2;${ink.head}mtidemark\u001B[0m `
      + `\u001B[38;2;${ink.quiet}m─ ${words} ${rule.join('')}\u001B[0m\r\n\r\n`, pace.opens)
  }

  /**
   * Prints `text` `after` milliseconds past the last chunk, first erasing
   * the strip where it stands.
   */
  #put(text: string, after = 0): void {
    this.#at += after
    this.#tape.push([this.#at, `${this.#erase()}${text}`])
  }

  /**
   * Draws the strip `#strip` sets out for `running`, `doing`, and `sweep`
   * `after` milliseconds past the last chunk, over the strip drawn before it.
   */
  #redraw(running: number, doing: string, sweep: number | null, after: number): void {
    this.#put(this.#strip(running, doing, sweep), after)
    this.#region = doing ? 3 : 2
  }

  /**
   * The rows `words` wraps onto after `lead`, which takes `width` cells, each
   * later row opening on the ledger's indent, and `right` set against the
   * far edge in the SGR `tone` where given.
   */
  #rowed(lead: string, width: number, words: string, right = '', tone = ''): string[] {
    const rows: string[] = []
    let line             = ''
    let head             = lead
    let used             = width
    for (const word of words.split(' ')) {
      if (line && used + line.length + 1 + word.length + (right ? right.length + 2 : 0) > this.cols) {
        rows.push(`${head}${line}`)
        head = ' '.repeat(INDENT)
        used = INDENT
        line = word
      } else line = line ? `${line} ${word}` : word
    }
    const gap = Math.max(2, this.cols - used - line.length - right.length)
    rows.push(right ? `${head}${line}${' '.repeat(gap)}${tone}${right}\u001B[0m` : `${head}${line}`)
    return rows
  }

  /**
   * Prints step `at` running, its strip redrawn each turn of the spinner, or
   * once where `still`, gh's login after the third, and its ledger row.
   */
  #step(at: number, still: boolean): void {
    const { ink, pace } = this
    const step          = this.steps[at]!
    const runs          = pace.runs[at]!
    for (let ms = 0; ms < runs; ms += still ? runs : pace.each) {
      const shown = Math.min(step.shows.length - 1, Math.floor(ms / runs * step.shows.length))
      const doing = step.shows[shown] ?? ''
      this.#redraw(at, doing, null, ms ? pace.each : 0)
      this.#tick += 1
    }
    if (at === 2) {
      this.#put(`${this.#next('copy the code gh prints, then press Enter')}\r\n\r\n`, pace.each)
      const begun = this.#at
      for (const [ms, text] of script.LOGIN) this.#tape.push([this.#at = begun + ms, text])
      this.#put('\u001B[?25l\r\n', pace.each * 3)
    }
    const span = this.#span
    const tone = fg(this.#tide(at * span + span / 2))
    const lead = ` ${chip(step.word, ink.chip)}  \u001B[1m${step.name}\u001B[0m  `
    const rows = this.#rowed(lead, INDENT + 2 + step.name.length, step.detail, step.took, tone)
    this.#put(`${rows.join('\r\n')}\r\n`, pace.row)
    this.#redraw(at + 1, '', null, 0)
  }

  /**
   * The strip with step `running` under way and `doing` quiet beneath it, a
   * crest at cell `sweep` across every segment where given.
   */
  #strip(running: number, doing: string, sweep: number | null): string {
    const { ink }  = this
    const span     = this.#span
    const shimmer  = this.#tick * 2 % (span + 6) - 3
    let bars       = ''
    let labels     = ''
    this.steps.forEach(({ label }, segment) => {
      const cells = Array.from({ length: span }, (_, cell) => segment * span + cell)
      const near  = (cell: number): number =>
        sweep === null ? cell - segment * span - shimmer : cell - sweep
      const crested = sweep !== null || segment === running
      if (crested) bars += ` ${cells.map(cell => `${this.#crested(cell, near(cell))}▄`).join('')}`
      else if (segment < running) bars += ` ${cells.map(cell => `${fg(this.#tide(cell))}▄`).join('')}`
      else bars += ` \u001B[38;2;${ink.bed}m${'▄'.repeat(span)}`
      bars += '\u001B[0m'
      const mark  = segment === running ? script.SPIN[this.#tick % script.SPIN.length] : String(segment + 1)
      const quiet = `\u001B[38;2;${ink.quiet}m`
      let color   = segment < running ? fg(this.#tide(segment * span + span / 2)) : quiet
      if (segment === running) color = `\u001B[1;38;2;${ink.head}m`
      labels     += ` ${color}${`${mark} ${label}`.padEnd(span)}\u001B[0m`
    })
    const shown = doing ? `\r\n \u001B[38;2;${ink.quiet}m$ ${doing.slice(0, this.cols - 4)}\u001B[0m` : ''
    return `${bars}\r\n${labels}${shown}`
  }

  /**
   * The tide's color at cell `cell` of the strip, from Toronto at its left
   * end to Seacaller at its right, each channel stepping from its shoal value
   * by a step truncated toward zero, as the script's integer arithmetic sets it.
   */
  #tide(cell: number): number[] {
    const total = this.#total
    const at    = Math.min(total - 1, Math.max(0, cell))
    return this.ink.shoal.map((value, rgb) =>
      value + Math.trunc((this.ink.deep[rgb]! - value) * at / (total - 1)))
  }
}
