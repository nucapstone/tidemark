import { withBase }                            from 'vitepress'
import { type VNode, defineAsyncComponent, h } from 'vue'

import { besides }      from '../../lib/config/sources.ts'
import type { Opening } from '../../lib/shared/content-schemas.ts'
import { anchors }      from './anchors.ts'
import { CoastMap }     from './coast-map.ts'
import { inputs }       from './inputs.ts'
import { ReadingOrder } from './reading-order.ts'
import { Team }         from './team.ts'
import * as ways        from './ways.ts'

/**
 * Where a drawing is drawn, meaning the page it closes and the words of the
 * section it wraps, each absent where it has none.
 */
export interface Placed {
  at?    : string
  words? : () => VNode[]
}

/**
 * The analysis graph, loaded only on the page that draws it, since its layout
 * carries dagre.
 */
const AnalysisGraph = defineAsyncComponent(async () => (await import('./analysis-graph.ts')).AnalysisGraph)
/**
 * The command panel, loaded only on the page that carries it, since it reads
 * every subcommand the command reference holds.
 */
const CommandLine = defineAsyncComponent(async () => (await import('./command-line.ts')).CommandLine)
const DRAWN: Record<Opening, (placed: Placed) => VNode> = {
  anchors         : anchors,
  cadence         : ways.cadence,
  coast           : () => h(CoastMap),
  'command-line'  : () => h(CommandLine),
  graph           : () => h(AnalysisGraph),
  identity        : ways.identity,
  inputs          : ({ words }) => inputs(words),
  'reading-order' : () => h(ReadingOrder),
  sources         : ({ at }) => sources(at),
  team            : ({ words }) => h(Team, null, { default: words }),
  'two-ways'      : ways.twoWays
}

/**
 * A way into each page that takes one source in full, other than the page it is
 * drawn under, numbered as the drawing and the table number them, so a reader
 * who has met the figure already knows what each number stands for.
 */
function sources(at?: string): VNode {
  return h('div', { class: 'tm-sources' }, besides(at).map(source =>
    h('a', { class: 'tm-source', href: withBase(source.page) }, [
      h('span', { class: 'tm-caps tm-source-number' }, String(source.number).padStart(2, '0')),
      h('span', { class: 'tm-source-title' }, source.title),
      h('p', {}, source.says)
    ])))
}

/**
 * The drawing a page opens or closes on, or one a section carries.
 *
 * Args:
 *   named  : The drawing the page's frontmatter or the rule placing it names,
 *     which is absent on most pages.
 *   placed : Which page it is drawn under, which the rail of sources reads so it
 *     never leads back to the page a reader is already on, and the words of the
 *     section it wraps.
 */
export const opening = (named: unknown, placed: Placed = {}): VNode | null =>
  typeof named === 'string' && Object.hasOwn(DRAWN, named) ? DRAWN[named as Opening](placed) : null
