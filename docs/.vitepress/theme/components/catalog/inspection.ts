import { computed, ref, watch } from 'vue'

import { GROUPS, filledBy } from '../../../lib/shared/catalog/catalog.ts'
import { CATALOG }          from '../../../lib/shared/catalog/schemas.ts'
import { Reach }            from '../../controls/reaching.ts'

/**
 * Everything the Station Catalog's figure reads and a reader moves, which its
 * ledger and its card share: the column picked and the one a reader reaches,
 * the place open in the ledger and the one a reader points at before opening
 * it, the value lit in the card's key, and the gauge pointed at and the one
 * held.
 */
export class Inspection extends Reach<string> {
  /**
   * The gauge pointed at, or the one held where a reader points at none.
   */
  readonly gauge = computed(() => this.pointed.value ?? this.pinned.value)
  /**
   * The index of the value lit in the card's key, cleared whenever the column
   * shown changes.
   */
  readonly lit = ref<number | null>(null)
  /**
   * The place open in the ledger, named as the catalog's table of columns
   * names it.
   */
  readonly opened = ref(CATALOG.places[0]!.filled)
  /**
   * The place a reader points at in the ledger before opening it.
   */
  readonly peeking = ref<string | null>(null)
  /**
   * The gauge a reader holds, which a second press on it lets go.
   */
  readonly pinned = ref<string | null>(null)
  /**
   * The gauge a reader points at, on the chart or in the row beneath it.
   */
  readonly pointed = ref<string | null>(null)
  /**
   * The place a reader points at, or the one open where they point at none.
   */
  readonly showing = computed(() => this.peeking.value ?? this.opened.value)

  constructor() {
    super(ref(GROUPS[0]!.columns[0]!.name))
    watch(this.shown, () => { this.lit.value = null })
  }

  /**
   * Opens the place `filled` names, keeping the picked column where that
   * place fills it too and otherwise picking the first column it fills.
   */
  readonly open = (filled: string): void => {
    this.opened.value = filled
    const names = filledBy(filled).map(column => column.name)
    if (!names.includes(this.picked.value)) this.picked.value = names[0]!
    this.pointing.value = null
  }
}
