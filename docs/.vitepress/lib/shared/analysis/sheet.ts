import * as svg from '@tidemark/kit/drawing'

import type { Graph }   from './schemas.ts'
import { type Mark, of } from '../drawing/paint.ts'

/**
 * One branch of a `Split`, its name over the operations it runs in order.
 */
interface Branch {
  name       : string
  operations : readonly Operation[]
}

/**
 * One operation of a step's process, as `docs:render` wrote it from the
 * record the step declares.
 */
export interface Operation {
  does     : string
  items    : readonly string[]
  runs     : readonly string[]
  settings : readonly Setting[]
}

/**
 * What a step does in plain words, as `docs:render` wrote it from the record
 * the step declares beside itself.
 */
export interface Process {
  fetched    : readonly string[]
  named?     : boolean
  operations : readonly (Operation | Split)[]
  summary    : string
}

/**
 * One setting an operation reads, beside the default `PipelineConfig`
 * declares for it, as JSON writes it.
 */
export interface Setting {
  default : unknown
  name    : string
}

/**
 * Operations a step runs side by side, one branch for each level or file it
 * splits by, beside what it splits by.
 */
export interface Split {
  branches : readonly Branch[]
  over     : string
}

/**
 * A part of an open step laid out at a width, as how tall it stands and the
 * marks it draws with its top left corner at a point.
 */
export interface Piece {
  height : number
  marks  : (x: number, y: number) => string[]
}

const BULLET = '• '

/**
 * The lines of `texts` stacked from the top down, each in `mark` at `size`,
 * one leading apart, every line after the first standing `hang` further in.
 */
function lines(texts: readonly string[], mark: Mark, size: number, graph: Graph, hang = 0): Piece {
  const step = size * graph.sheet.lead
  return {
    height : texts.length * step,
    marks  : (x, y) => texts.map((text, index) => svg.words(text, {
      class       : of(mark),
      'font-size' : size,
      x           : svg.fmt(index > 0 ? x + hang : x),
      y           : svg.fmt(y + index * step)
    }))
  }
}

/**
 * Where each of `pieces` stands below the first once stacked `gap` apart.
 */
const offsets = (pieces: readonly Piece[], gap: number): number[] =>
  pieces.map((_, index) => pieces.slice(0, index).reduce((sum, piece) => sum + piece.height + gap, 0))

/**
 * The pieces stacked from the top down, `gap` apart, leaving out a piece
 * holding nothing.
 */
function stacked(pieces: readonly Piece[], gap: number): Piece {
  const kept = pieces.filter(piece => piece.height > 0)
  const tops = offsets(kept, gap)
  return {
    height : Math.max(0, ...kept.map((piece, index) => tops[index]! + piece.height)),
    marks  : (x, y) => kept.flatMap((piece, index) => piece.marks(x, y + tops[index]!))
  }
}

/**
 * The card one operation draws, meaning its sentence, the points beneath it,
 * each setting it reads beside its default, and each function it runs, in the
 * numerals' face, on a sunken ground the width it is laid at.
 */
function card(operation: Operation, width: number, graph: Graph): Piece {
  const { advance, code, mono, pad, size } = graph.sheet
  const inner = width - pad * 2
  const body  = (text: string, room: number): string[] => wrapped(text, room, size, advance)
  const hang  = indent(size, graph)
  const items = operation.items.map(item => lines(
    body(item, inner - hang).map((line, index) => index === 0 ? BULLET + line : line),
    'dag-words',
    size,
    graph,
    hang
  ))
  const content = stacked([
    lines(operation.does ? body(operation.does, inner) : [], 'dag-words', size, graph),
    stacked(items, 0),
    lines(operation.settings.flatMap(one => wrapped(said(one), inner, code, mono)), 'dag-setting', code, graph),
    lines(operation.runs.flatMap(name => wrapped(name, inner, code, mono)), 'dag-runs', code, graph)
  ], graph.sheet.gap / 2)
  const height = content.height + pad * 2
  return {
    height : height,
    marks  : (x, y) => [
      svg.el('rect', { class: of('dag-card'), height: svg.fmt(height), rx: graph.box.radius, width: svg.fmt(width), x: svg.fmt(x), y: svg.fmt(y) }),
      ...content.marks(x + pad, y + pad)
    ]
  }
}

/**
 * The operations run one after another, each card `sheet.flow` below the one
 * before, with a line and a head running down between them.
 */
function flow(operations: readonly (Operation | Split)[], width: number, graph: Graph): Piece {
  const pieces = operations.map(one => splits(one) ? split(one, width, graph) : card(one, width, graph))
  const joined = stacked(pieces, graph.sheet.flow)
  return {
    height : joined.height,
    marks  : (x, y) => {
      const { head } = graph.sheet
      const middle = x + width / 2
      const tops   = offsets(pieces, graph.sheet.flow)
      const joints = pieces.slice(0, -1).map((piece, index) => {
        const foot = y + tops[index + 1]! - 1
        return svg.el('path', {
          class : of('dag-flow'),
          d     : [
            svg.plumb(middle, y + tops[index]! + piece.height, foot),
            `M${svg.xy([middle - head, foot - head])} L${svg.xy([middle, foot])} L${svg.xy([middle + head, foot - head])}`
          ].join(' ')
        })
      })
      return [...joined.marks(x, y), ...joints]
    }
  }
}

/**
 * The room a point's bullet takes before its words, which every line after
 * its first hangs from.
 */
const indent = (size: number, graph: Graph): number => size * graph.sheet.advance * 2

/**
 * Whether a step's process holds an operation to open into, which a step
 * declaring no process or only its summary and fetches does not.
 */
export const opens = (process?: Process | null): boolean => (process?.operations.length ?? 0) > 0

/**
 * A setting as the card writes it, its name beside its default.
 */
export const said = (setting: Setting): string => `${setting.name} = ${shown(setting.default)}`

/**
 * The words a default reads as, a list's items joined by commas and nothing
 * written as none.
 */
export function shown(value: unknown): string {
  if (Array.isArray(value)) return value.map(shown).join(', ')
  return value === null || value === undefined ? 'none' : String(value)
}

/**
 * A step's process as its open box draws it beneath the box's head, its
 * summary over the operations it runs, laid at `width`.
 *
 * Args:
 *   process : The process the step declares.
 *   width   : The width of the open box.
 *   graph   : The sizes the sheet reads.
 */
export const sheetOf = (process: Process, width: number, graph: Graph): Piece =>
  padded(inner => stacked([summed(process, inner, graph), flow(process.operations, inner, graph)], graph.sheet.gap * 2), width, graph)

/**
 * A piece laid `sheet.pad` inside each side of `width`, from what `inner`
 * lays at the width left inside.
 */
function padded(inner: (width: number) => Piece, width: number, graph: Graph): Piece {
  const { pad } = graph.sheet
  const body    = inner(width - pad * 2)
  return {
    height : body.height + pad * 2,
    marks  : (x, y) => body.marks(x + pad, y + pad)
  }
}

/**
 * A step's summary as the lines it wraps to at `width`.
 */
const summed = (process: Process, width: number, graph: Graph): Piece =>
  lines(wrapped(process.summary, width, graph.sheet.size, graph.sheet.advance), 'dag-says', graph.sheet.size, graph)

/**
 * The piece `lay` draws at `width` for each of `steps` declaring a process,
 * by the step's name.
 */
export const piecesOf = (
  steps : readonly { name: string, process?: Process | null }[],
  lay   : (process: Process, width: number, graph: Graph) => Piece,
  width : number,
  graph : Graph
): Map<string, Piece> =>
  new Map(steps.flatMap(step => step.process ? [[step.name, lay(step.process, width, graph)] as const] : []))

/**
 * A step's summary as a closed box in the expanded view sets it beneath the
 * box's name, laid at `width`.
 *
 * Args:
 *   process : The process the step declares.
 *   width   : The width of the box.
 *   graph   : The sizes the summary reads.
 */
export const summaryOf = (process: Process, width: number, graph: Graph): Piece =>
  padded(inner => summed(process, inner, graph), width, graph)

/**
 * Whether `one` runs side by side as a `Split` rather than as one operation.
 */
export const splits = (one: Operation | Split): one is Split => 'branches' in one

/**
 * The operations a step runs side by side, under a dashed rule naming what
 * they split by, each branch a column under its name.
 */
function split(sides: Split, width: number, graph: Graph): Piece {
  const { code, gap, mono, pad } = graph.sheet
  const count                    = sides.branches.length
  const room                     = (width - pad * 2 - gap * (count - 1)) / count
  const label                    = lines(wrapped(sides.over, width - pad * 2, code, mono), 'dag-label', code, graph)
  const branches                 = sides.branches.map(branch => stacked([
    lines(wrapped(branch.name, room, code, mono), 'dag-label', code, graph),
    flow(branch.operations, room, graph)
  ], gap))
  const tallest = Math.max(0, ...branches.map(branch => branch.height))
  const height  = pad + label.height + gap + tallest + pad
  return {
    height : height,
    marks  : (x, y) => [
      svg.el('rect', { class: of('dag-split'), height: svg.fmt(height), rx: graph.box.radius, width: svg.fmt(width), x: svg.fmt(x), y: svg.fmt(y) }),
      ...label.marks(x + pad, y + pad),
      ...branches.flatMap((branch, index) =>
        branch.marks(x + pad + index * (room + gap), y + pad + label.height + gap))
    ]
  }
}

/**
 * Breaks `text` into lines no wider than `width` at `size`, reading each
 * character as `advance` of an em, at the spaces between its words, a word
 * longer than a line standing alone on its own.
 */
export function wrapped(text: string, width: number, size: number, advance: number): string[] {
  const most = Math.max(1, Math.floor(width / (size * advance)))
  return text.split(/\s+/u).filter(Boolean).reduce<string[]>((rows, word) => {
    const last = rows.at(-1)
    if (last !== undefined && last.length + 1 + word.length <= most) rows[rows.length - 1] = `${last} ${word}`
    else rows.push(word)
    return rows
  }, [])
}
