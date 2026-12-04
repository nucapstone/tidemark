import * as analysis           from '../../../../docs/.vitepress/lib/shared/analysis/graph.ts'
import * as plate              from '../../../../docs/.vitepress/lib/shared/analysis/plate.ts'
import * as marks              from '../../../../docs/.vitepress/lib/shared/drawing/marks.ts'
import * as network            from '../../../../docs/.vitepress/lib/shared/schedule/network.ts'
import { READINGS }            from '../../../../docs/.vitepress/theme/shared/readings.tsx'
import * as markup             from '../harness/markup.ts'
import { COMMITTED, ON_PAGES } from './drawn.ts'

/**
 * Every mark anything on the site actually draws, which is each committed
 * figure on its own paper, each drawing a page sets beyond them, the analysis
 * graph expanded with every step open into its process, the half swath's
 * glyph and its steps the ring map's key and chip set, each swatch
 * the strip's key sets beside its words, and the swatches of the survey's
 * band, its benchmark, and the gauge the cadence starts from, which the
 * panels, the inputs, and the cadence set beside theirs.
 */
export const CARRIED = new Set([
  ...Object.values(COMMITTED).map(({ file }) => file),
  ...ON_PAGES,
  plate.analysisGraph(analysis.laid(analysis.STEPS, undefined, { opened: new Set(analysis.STEPS.map(step => step.name)), told: true })),
  ...Object.values(plate.tide(analysis.laid().steps.at(-1)!.name, analysis.laid())),
  ...READINGS.map(reading => marks.key(reading.mark)),
  network.pairMark(),
  network.stepsMark(),
  ...(['band', 'bench', 'gauge'] as const).map(marks.key)
].flatMap(drawn => Array.from(markup.marksIn(drawn))).filter(name => name.startsWith('tr-')))
