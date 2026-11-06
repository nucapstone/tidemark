import { type ShallowRef, onMounted, shallowRef } from 'vue'

import { FOCUSES, type Focus } from '../../../../lib/shared/drawing/paint.ts'

/**
 * One row of the page's table, the source and what its other cells hold as the
 * page renders them, read from the table itself, so the words stay
 * declared once.
 */
export interface Row {
  focus   : Focus
  handles : string
  name    : string
  shows   : string
  studies : string
}

/**
 * A cell's markup with every id taken out, since the table keeps its own while
 * it hides.
 */
function bare(cell: Element | undefined): string {
  const copy = cell?.cloneNode(true) as Element | undefined
  copy?.querySelectorAll('[id]').forEach(node => { node.removeAttribute('id') })
  return copy?.innerHTML ?? ''
}

/**
 * What the page's table says over its columns, read with its rows.
 */
interface Columns {
  handles : string
  shows   : string
  studies : string
}

export interface Table {
  columns : Columns
  rows    : readonly Row[]
}

const NOTHING: Table = { columns: { handles: '', shows: '', studies: '' }, rows: [] }

/**
 * The rows of the page's first table, in the order the drawing numbers them.
 */
export function useTable(): ShallowRef<Table> {
  const table = shallowRef(NOTHING)
  onMounted(() => {
    const found = document.querySelector('.vp-doc h1 ~ table')
    if (!found) return
    const [, , shows, handles, studies] = [...found.querySelectorAll('thead th')].map(cell => cell.textContent)
    table.value = {
      columns : { handles: handles ?? '', shows: shows ?? '', studies: studies ?? '' },
      rows    : [...found.querySelectorAll('tbody tr')].map((row, at) => {
        const cells = row.querySelectorAll('td')
        return {
          focus   : FOCUSES[at]!,
          handles : bare(cells[3]),
          name    : cells[1]?.textContent ?? '',
          shows   : bare(cells[2]),
          studies : bare(cells[4])
        }
      })
    }
  })
  return table
}
