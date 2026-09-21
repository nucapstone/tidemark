import { type VNode, defineComponent, h, ref } from 'vue'

import * as paint from '../../lib/shared/paint.ts'

/** What each mark on the strip stands for, since the drawing itself carries no words. */
export const READINGS: readonly {
  mark  : paint.Swatch
  name  : paint.Source
  says  : string
  short : string
}[] = [
  {
    mark  : 'trace',
    name  : 'gauge',
    says  : 'The gauge draws without stopping, one reading every six minutes, as a distance down '
          + 'to the water.',
    short : 'Continuous'
  },
  {
    mark  : 'ring',
    name  : 'satellite',
    says  : 'A pass reads that same water from orbit, and the ring shows how far it sat above the '
          + 'gauge’s line.',
    short : 'Per pass'
  },
  {
    mark  : 'step',
    name  : 'foot',
    says  : 'Between one pass and the next the satellite says nothing, so the foot holds the last '
          + 'reading flat until a new one replaces it.',
    short : 'Between passes'
  }
]

/** How long a pointer must rest before a key opens, and how long one may leave before it closes. */
const DWELL = 140
const SWAP  = 60
const GRACE = 220

/** How long the pen takes over one character, which sets how long a sentence takes to arrive. */
const PER_CHARACTER = 17

/**
 * The strip's key, which writes the sentence for whichever mark a reader
 * reaches for, at the speed the recorder draws, and lights that mark on the
 * drawing while the other two fall back. Opening waits a beat so a pointer
 * crossing the row opens nothing, and leaving the row closes again, since
 * holding one open would leave most of the drawing dimmed behind a reader who
 * has moved on.
 */
export const StripKey = defineComponent({
  name  : 'StripKey',
  props : { lit: { required: true, type: Function } },

  setup(props) {
    const open    = ref<paint.Source | null>(null)
    const writing = ref(false)
    let timer: ReturnType<typeof setTimeout> | undefined
    let penned: ReturnType<typeof setTimeout> | undefined

    const settle = (name: paint.Source | null): void => {
      if (open.value === name) return
      open.value = name
      ;(props.lit as (given: paint.Source | null) => void)(name)
      clearTimeout(penned)
      writing.value = name !== null
      if (name) {
        const said = READINGS.find(reading => reading.name === name)!.says
        penned = setTimeout(() => { writing.value = false }, said.length * PER_CHARACTER + 400)
      }
    }

    const after = (wait: number, name: paint.Source | null): void => {
      clearTimeout(timer)
      timer = setTimeout(() => settle(name), wait)
    }

    const control = (reading: (typeof READINGS)[number]): VNode => h('button', {
      class          : ['tm-key', `tm-tone-${reading.name}`],
      'data-open'    : String(open.value === reading.name),
      onBlur         : () => after(GRACE, null),
      onClick        : () => { clearTimeout(timer); settle(reading.name) },
      onFocus        : () => after(0, reading.name),
      onPointerenter : () => after(open.value === null ? DWELL : SWAP, reading.name),
      onPointerleave : () => after(GRACE, null),
      type           : 'button'
    }, [
      h('i', { class: 'tm-key-mark', innerHTML: paint.key(reading.mark) }),
      h('span', { class: 'tm-key-name' }, reading.short)
    ])

    return () => h('div', { class: 'tm-key-rack' }, [
      h('div', { class: 'tm-key-row' }, READINGS.map(control)),
      h('p', { class: 'tm-key-line', 'data-writing': String(writing.value) }, [
        ...READINGS.map(reading => h('span', {
          'data-open' : String(open.value === reading.name),
          style       : { '--tm-write': `${reading.says.length * PER_CHARACTER}ms` }
        }, reading.says)),
        h('span', { class: 'tm-key-nib' })
      ])
    ])
  }
})
