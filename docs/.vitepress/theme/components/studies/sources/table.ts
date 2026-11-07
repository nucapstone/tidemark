import { type Slots, type VNode, type VNodeChild, cloneVNode, h } from 'vue'

import { FOCUSES, type Focus } from '../../../../lib/shared/drawing/paint.ts'

/**
 * One row of the section's table, the source and what its other cells hold,
 * read from the table's own VNodes, so the words stay declared once and the
 * server renders them.
 */
export interface Row {
  focus   : Focus
  handles : VNodeChild
  name    : string
  shows   : VNodeChild
  source  : VNodeChild
  studies : VNodeChild
}

/**
 * What the section's table says over its columns, read with its rows.
 */
export interface Columns {
  handles : string
  shows   : string
  source  : string
  studies : string
}

export interface Table {
  columns : Columns
  rows    : readonly Row[]
}

/**
 * The elements `tags` name in turn beneath `node`, one tag for each level down.
 */
const within = (node: VNode | undefined, ...tags: readonly string[]): VNode[] =>
  tags.reduce<VNode[]>(
    (nodes, tag) => nodes.flatMap(({ children }) => Array.isArray(children) ? (children as VNode[]).filter(child => child.type === tag) : []),
    node ? [node] : []
  )

/**
 * The words beneath `node`, through the slot of a component standing among them.
 */
const textOf = ({ children }: VNode): string => {
  if (typeof children === 'string') return children
  const inner = Array.isArray(children) ? children : (children as Slots | null)?.default?.()
  return ((inner ?? []) as VNode[]).map(textOf).join('')
}

/**
 * A copy of `node` and of every element beneath it with its id taken out, since
 * the table folded beneath keeps its own.
 */
const bare = (node: VNode): VNode => typeof node.type === 'string'
  ? h(node.type, { ...node.props, id: undefined }, Array.isArray(node.children) ? (node.children as VNode[]).map(bare) : node.children as string)
  : cloneVNode(node)

/**
 * What the cell `cell` holds, copied to stand on the card.
 */
const said = (cell: VNode): VNodeChild => bare(cell).children as VNodeChild

/**
 * The rows of `table`, in the order `FOCUSES` lists the sources.
 *
 * Args:
 *   table: The section's table, as the widget takes it in its words.
 */
export function tableOf(table?: VNode): Table {
  const [, source, shows, handles, studies] = within(table, 'thead', 'tr', 'th').map(textOf)
  return {
    columns : { handles: handles ?? '', shows: shows ?? '', source: source ?? '', studies: studies ?? '' },
    rows    : within(table, 'tbody', 'tr').map((row, at) => {
      const [, named, showing, handling, studied] = within(row, 'td') as [VNode, VNode, VNode, VNode, VNode]
      return {
        focus   : FOCUSES[at]!,
        handles : said(handling),
        name    : textOf(named),
        shows   : said(showing),
        source  : said(named),
        studies : said(studied)
      }
    })
  }
}
