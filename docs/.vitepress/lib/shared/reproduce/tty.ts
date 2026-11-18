/**
 * What a session prints, each chunk at the milliseconds after the command
 * was typed.
 */
export type Tape = readonly (readonly [number, string])[]

/**
 * A cell's look: its foreground and background, each a 24-bit color, one of
 * the 16 ANSI colors by its index, or null for the terminal's own, and its
 * weight and underline.
 */
export interface Brush {
  bg   : number | string | null
  bold : boolean
  dim  : boolean
  fg   : number | string | null
  line : boolean
}

/**
 * A run of cells sharing one look, and the text they hold.
 */
export interface Stroke {
  look : Brush
  text : string
}

/**
 * The look a cell takes after a reset.
 */
const PLAIN: Brush = { bg: null, bold: false, dim: false, fg: null, line: false }
/**
 * The control sequence opening an escape's body: its parameters and the
 * letter ending it.
 */
const SEQUENCE = /^\[([?\d;]*)([@-~])/u

/**
 * The text a row holds, as runs of one look each, its trailing blanks left
 * out.
 */
export function strokesOf(cells: readonly (readonly [string, Brush])[]): Stroke[] {
  const runs: Stroke[] = []
  const end         = cells.findLastIndex(([glyph, look]) => glyph !== ' ' || look.bg !== null) + 1
  for (const [glyph, look] of cells.slice(0, end)) {
    const last = runs.at(-1)
    if (last?.look === look) last.text += glyph
    else runs.push({ look, text: glyph })
  }
  return runs
}

/**
 * A terminal `cols` columns wide, reading what a session prints: text, a
 * carriage return, a line feed, the cursor moved up a row or to a column, a
 * row erased whole or from the cursor on, the cursor shown or hidden, and
 * SGR's weights, underline, and colors, 16 and 24-bit.
 */
export class Screen {
  col    = 0
  cursor = true
  look   = PLAIN
  row    = 0
  readonly cols : number
  readonly rows : [string, Brush][][] = [[]]

  constructor(cols: number) {
    this.cols = cols
  }

  /**
   * The screen `cols` wide once it has read every chunk of `tape`.
   */
  static of(tape: Tape, cols: number): Screen {
    const screen = new Screen(cols)
    for (const [, text] of tape) screen.feed(text)
    return screen
  }

  /**
   * Reads `text`, every escape in it whole.
   */
  feed(text: string): void {
    const [lead, ...escapes] = text.split('\u001B')
    this.print(lead!)
    for (const escape of escapes) {
      const [whole = '', body = '', final = ''] = SEQUENCE.exec(escape) ?? []
      this.control(body, final)
      this.print(escape.slice(whole.length))
    }
  }

  /**
   * Row `at`, made where the screen has not reached it.
   */
  private at(at: number): [string, Brush][] {
    while (this.rows.length <= at) this.rows.push([])
    return this.rows[at]!
  }

  /**
   * Acts on the control sequence of parameters `body` ending on `final`.
   */
  private control(body: string, final: string): void {
    if (body === '?25') {
      this.cursor = final === 'h'
      return
    }
    const params = body ? body.split(';').map(Number) : []
    if (final === 'm') this.sgr(params.length > 0 ? params : [0])
    else if (final === 'A') this.row = Math.max(0, this.row - Math.max(1, params[0] ?? 1))
    else if (final === 'G') this.col = Math.min(this.cols - 1, Math.max(1, params[0] ?? 1) - 1)
    else if (final === 'K') {
      const line  = this.at(this.row)
      line.length = params[0] === 2 ? 0 : Math.min(line.length, this.col)
    }
  }

  /**
   * Prints the plain text `text`, wrapping at the screen's edge.
   */
  private print(text: string): void {
    for (const glyph of text) {
      if (glyph === '\r') this.col = 0
      else if (glyph === '\n') this.at(this.row += 1)
      else {
        if (this.col === this.cols) [this.row, this.col] = [this.row + 1, 0]
        const line = this.at(this.row)
        while (line.length < this.col) line.push([' ', PLAIN])
        line[this.col++] = [glyph, this.look]
      }
    }
  }

  /**
   * Sets the look SGR's parameters `params` name, each 38 or 48 reading the
   * color after it.
   */
  private sgr(params: readonly number[]): void {
    const look = { ...this.look }
    for (let at = 0; at < params.length; at += 1) {
      const code = params[at]!
      if (code === 0) Object.assign(look, PLAIN)
      else if (code === 1) look.bold = true
      else if (code === 2) look.dim = true
      else if (code === 4) look.line = true
      else if (code === 22) look.bold = look.dim = false
      else if (code === 24) look.line = false
      else if (code === 39) look.fg = null
      else if (code === 49) look.bg = null
      else if (code >= 30 && code <= 37) look.fg = code - 30
      else if (code >= 90 && code <= 97) look.fg = code - 82
      else if (code === 38 || code === 48) {
        const color = `rgb(${params.slice(at + 2, at + 5).join(' ')})`
        if (code === 38) look.fg = color
        else look.bg = color
        at += 4
      }
    }
    this.look = look
  }
}
