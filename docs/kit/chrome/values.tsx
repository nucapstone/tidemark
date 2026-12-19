import { type InjectionKey, type SlotsType, type VNode, inject } from 'vue'

/**
 * A section's own words around the one table a widget stands in for.
 */
interface Around {
  after  : VNode[]
  before : VNode[]
  table? : () => VNode[]
}

/**
 * What stands at the end of the line a widget's table folds shut on, beside the
 * fold rather than inside its summary, since a summary is a control and holds
 * no control of its own, the stamp of the visual a section's figure draws,
 * which the figure provides, or nothing where a drawing provides `null` for
 * the lines it sets as examples rather than as its own.
 */
export const STAMPED: InjectionKey<(() => VNode) | null> = Symbol('stamped')
/**
 * The slot a drawing standing over a section or a region takes its words in,
 * empty where it stands beside none.
 */
export const WORDS = Object as SlotsType<{ default?: () => VNode[] }>

/**
 * The table `word` holds, where the word is the table itself or the block
 * the site's renderer sets a table of the page's own words in, which holds
 * the table alone.
 *
 * Args:
 *   word: One of a section's own words, as the widget takes it in.
 */
export const tableIn = (word?: VNode): VNode | undefined =>
  word?.type === 'table' ? word : (Array.isArray(word?.children) ? word.children as VNode[] : []).find(child => child.type === 'table')

/**
 * A section's own words split around the one table a widget stands in for,
 * as the words before it, the table, and the words after it, so the widget
 * takes the table's place with the table folded shut beneath it. A section
 * holding no table sets every word ahead of the widget.
 *
 * Args:
 *   words: The section's own words, as the widget takes them in.
 */
export function aroundTable(words?: () => VNode[]): Around {
  const all = words?.() ?? []
  const at  = all.findIndex(word => tableIn(word))
  return at < 0
    ? { after: [], before: all }
    : { after: all.slice(at + 1), before: all.slice(0, at), table: () => [all[at]!] }
}

/**
 * The table a widget stands over, which the page keeps for GitHub's file view
 * and the site's search, folded shut beneath the widget, so a reader without
 * scripts, or one who wants the grid read out, still reaches every value it
 * holds, with the widget's stamp at the end of the line it folds shut on. A
 * widget drawn with no table beneath it sets nothing.
 *
 * Args:
 *   words : The region's own table, as the widget takes it in.
 *   label : The words the fold's summary opens on.
 */
export function everyValue(words?: () => VNode[], label = 'Every value as a table'): VNode | null {
  if (!words) return null
  const fold = (
    <details class='group/values tm-values'>
      <summary class='flex w-fit cursor-pointer list-none items-center gap-10 caps text-quiet hover:text-link marker-none group-open/values:mb-8 motion-safe:transition-colors motion-safe:duration-hover'>
        {ring()}{label}
      </summary>
      {words()}
    </details>
  )
  const stamp = inject(STAMPED, null)?.()
  return stamp ? <div class='tm-values-stamped'>{fold}{stamp}</div> : fold
}

/**
 * The ring the summary opens on, holding a plus whose upright folds down into
 * a minus as the table opens, or as the control holding it in a group marks
 * itself expanded, hidden from a screen reader, which reads the fold's or the
 * control's own state.
 */
export const ring = (): VNode => (
  <span
    aria-hidden='true'
    class='tm-values-ring relative size-18 flex-none rounded-10 border border-current/60 group-open/values:border-link group-open/values:bg-tint group-open/values:text-link motion-safe:transition-colors motion-safe:duration-move'
  >
    <span class='tm-values-bar absolute top-1/2 left-1/2 h-1.5 w-8 -translate-1/2 rounded-1 bg-current motion-safe:transition-transform motion-safe:duration-move' />
    <span class='tm-values-bar tm-values-upright absolute top-1/2 left-1/2 h-1.5 w-8 -translate-1/2 rotate-90 rounded-1 bg-current group-open/values:rotate-180 group-aria-expanded:rotate-180 motion-safe:transition-transform motion-safe:duration-move' />
  </span>
)
