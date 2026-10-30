import * as svg                                from '@tidemark/kit/drawing'
import { useDriven, useFolding, useSettled }   from '@tidemark/kit/motion'
import { type VNode, defineComponent, h, ref } from 'vue'

import { ticking }                                      from '../../../../lib/shared/drawing/frames.ts'
import { of }                                           from '../../../../lib/shared/drawing/paint.ts'
import * as palette                                     from '../../../../lib/shared/identity/palette.ts'
import { SECTIONS }                                     from '../../../../lib/shared/site/registries.ts'
import { MARKS }                                        from '../../../shared/marks.ts'
import { MotionSwitch }                                 from '../../layout/motion.tsx'
import { HUES, PARTS, type Scened, stepping, useParts } from './parts.ts'

const RATIOS = [4.49, 5.31, 9.86] as const
const TIDES  = [3, 5] as const

/**
 * The tide line the clock runs a dot along, `cycles` cycles across the plate.
 */
const TIDE   = { height: 160, swing: 52, width: 340 }
const tideAt = (u: number, cycles: number): svg.Point =>
  [14 + u * (TIDE.width - 28), TIDE.height / 2 - TIDE.swing * Math.sin(u * svg.TAU * cycles)]
const LINES  = TIDES.map(cycles => svg.trail(svg.range(0, 240, 1).map(at => tideAt(at / 240, cycles))))

/**
 * Runs `place` on every frame while the drawing `drawn` moves, with the
 * seconds it has moved for, which hold while the site's drawings hold or
 * while the drawing is off the screen.
 */
function useClock(drawn: () => SVGElement | undefined, place: (run: number) => void): void {
  let run     = 0
  const clock = ticking((seconds) => {
    run += seconds
    place(run)
  })
  useDriven(() => clock, drawn)
}

/**
 * Sets the dot `dot` reads at each point a drawing's clock moves it to.
 */
const placing = (dot: () => SVGCircleElement | undefined) => ([x, y]: svg.Point): void => {
  dot()?.setAttribute('cx', svg.fmt(x))
  dot()?.setAttribute('cy', svg.fmt(y))
}

/**
 * A figure gliding to each new contrast ratio a press steps it on to.
 */
const Gliding = defineComponent({
  setup() {
    const at    = ref(0)
    const shown = useSettled(() => RATIOS[at.value]!)
    return () => h('div', { class: PARTS.row() }, [
      h('code', { class: PARTS.figure() }, `${shown.value.toFixed(2)}:1`),
      stepping('Next ratio', () => { at.value = (at.value + 1) % RATIOS.length })
    ])
  }
})

/**
 * The site's bar holding its own switch every moving drawing answers to, a
 * tide line a dot runs along on the browser's clock, which folds away while
 * it changes how many tides it draws, and a figure gliding to each new value.
 */
const Motion = defineComponent({
  setup() {
    const part    = useParts()
    const drawn   = ref<SVGElement>()
    const dot     = ref<SVGCircleElement>()
    const tides   = ref(0)
    const folding = useFolding()
    const place   = placing(() => dot.value)
    useClock(() => drawn.value, (run) => { place(tideAt(run / 9 % 1, TIDES[tides.value]!)) })
    return () => h('div', { class: PARTS.scene() }, [
      h('div', { class: ['flex items-center gap-12 rounded-8 bg-raised px-14 py-8', PARTS.full()] }, [
        h('img', { alt: '', class: 'block h-24 w-auto shrink-0', src: MARKS.monogram }),
        h('span', { class: 'min-w-0 flex-1 truncate text-13 text-quiet' }, SECTIONS.map(section => section.label).join(' · ')),
        part('motion', h(MotionSwitch))
      ]),
      part('driven', h('svg', {
        'aria-label' : 'A dot running along a tide line',
        'class'      : [PARTS.drawing(), 'motion-safe:transition-opacity', folding.folding.value ? 'opacity-0' : 'opacity-100'],
        'ref'        : drawn,
        'role'       : 'img',
        'viewBox'    : `0 0 ${TIDE.width} ${TIDE.height}`
      }, [
        h('path', { class: of('rail'), d: svg.trail([[14, TIDE.height / 2], [TIDE.width - 14, TIDE.height / 2]]) }),
        h('path', { class: of('trace'), d: LINES[tides.value] }),
        h('circle', { class: of('bead'), cx: 14, cy: TIDE.height / 2, r: 6, ref: dot })
      ]), PARTS.full()),
      part('folding', stepping(`Draw ${TIDES[(tides.value + 1) % TIDES.length]} tides`, () => {
        folding.fold(() => { tides.value = (tides.value + 1) % TIDES.length })
      })),
      part('settled', h(Gliding))
    ])
  }
})

export const MOTION: Scened = {
  scene    : Motion,
  examples : {
    driven: {
      'A Drawing on the Clock': defineComponent({
        setup() {
          const drawn = ref<SVGElement>()
          const dot   = ref<SVGCircleElement>()
          const place = placing(() => dot.value)
          useClock(() => drawn.value, (run) => { place(svg.polar([60, 60], 44, run / 4 * svg.TAU)) })
          return (): VNode => h('svg', { 'aria-label': 'A dot running round an orbit', 'class': 'tr block size-full', 'ref': drawn, 'role': 'img', 'viewBox': '0 0 120 120' }, [
            h('circle', { class: of('rail'), cx: 60, cy: 60, r: 44 }),
            h('circle', { class: of('bead'), cx: 104, cy: 60, r: 5, ref: dot })
          ])
        }
      })
    },
    folding: {
      'A View Folding Away': defineComponent({
        setup() {
          const folding = useFolding()
          const at      = ref(0)
          return () => h('div', { class: PARTS.well() }, [
            h('p', { class: [PARTS.said(), 'motion-safe:transition-opacity', folding.folding.value ? 'opacity-0' : 'opacity-100'] }, `The view of ${palette.NAMES[HUES[at.value]!]}`),
            stepping('Change the view', () => { folding.fold(() => { at.value = (at.value + 1) % HUES.length }) })
          ])
        }
      })
    },
    motion  : { 'The Bar\'s Switch': MotionSwitch },
    settled : { 'A Figure That Glides': Gliding }
  }
}
