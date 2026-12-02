import { tv }                                    from 'tailwind-variants/lite'
import { type VNode, computed, defineComponent } from 'vue'

import { useCount } from '../../../lib/shared/reproduce/counting.ts'
import { code }     from './parts.tsx'
import { data }     from './suite.data.ts'

/**
 * The pieces of the suite's run: its head naming the command and the count
 * passed, a lane for each folder holding a block for each module, each block
 * filling once run, and its foot with the totals.
 */
const LANES = tv({
  slots: {
    block : 'h-14 min-w-2 basis-0 rounded-2 border motion-safe:transition-colors motion-safe:duration-fill '
          + 'motion-safe:ease-glide',
    count : 'font-numerals text-13 text-quiet tabular-nums',
    fill  : 'flex gap-2',
    foot  : 'flex flex-wrap gap-x-12 gap-y-2 border-t border-rule pt-8 font-numerals text-12 text-quiet',
    head  : 'flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4 border-b border-rule pb-8',
    key   : 'basis-full font-text italic @min-460:ml-auto @min-460:basis-auto',
    lane  : 'flex flex-wrap items-center gap-x-8 gap-y-2',
    lanes : 'grid gap-6',
    mods  : 'order-1 w-32 text-right font-numerals text-12 text-quiet tabular-nums @min-460:order-2',
    n     : 'text-17 font-600 text-ink',
    name  : 'flex-1 font-numerals text-12 text-ink @min-460:w-112 @min-460:flex-none',
    run   : 'inline-flex items-baseline gap-8',
    suite : '@container grid gap-12',
    total : '',
    track : 'order-2 min-w-0 basis-full @min-460:order-1 @min-460:flex-1 @min-460:basis-0'
  },

  variants: {
    over : { true: { total: 'font-600 text-ink' } },
    ran  : {
      false : { block: 'edge-quiet/26 wash-quiet/16' },
      true  : { block: 'border-transparent bg-seacaller-shown' }
    }
  }
})
/**
 * Sets a count of tests with its thousands grouped.
 */
const TESTS = new Intl.NumberFormat('en-US')
/**
 * The milliseconds between one module finishing and the next.
 */
const TICK = 34
/**
 * The tests of each module, in a lane for each folder directly under
 * `tests/py/`, the lanes and their modules in the order of their paths, as the
 * suite's recorded run counted them.
 */
const lanes = [...Map.groupBy(data.folders, ({ folder }) => folder.split('/', 3).join('/'))]
  .map(([folder, held]) => ({ folder, modules: held.flatMap(({ modules }) => modules) }))
/**
 * The tests each folder holds, all of them together, and the most any one
 * folder holds, which sets the longest lane.
 */
const sums   = lanes.map(({ modules }) => modules.reduce((sum, count) => sum + count, 0))
const weight = sums.reduce((sum, count) => sum + count, 0)
const widest = Math.max(...sums)
/**
 * Every module as its folder and its place in it, in the order the workers
 * finish them, a fixed shuffle, so every render finishes them alike.
 */
const finished: readonly (readonly [number, number])[] = shuffled(
  lanes.flatMap(({ modules }, folder) => modules.map((_, at) => [folder, at] as const))
)
/**
 * How many modules finish before each one, under its folder and its place in
 * that folder.
 */
const ranks = new Map(finished.map(([folder, at], rank) => [`${folder}:${at}`, rank]))

/**
 * The modules `all` in an order a linear congruential sequence from a fixed
 * seed sets, the same on every call.
 */
function shuffled<Each>(all: readonly Each[]): Each[] {
  const keys = all.map((_, at) => (7 * 9301 ** (at + 1) + 49_297 * at) % 233_280)
  return all.map((each, at) => [keys[at]!, each] as const)
    .toSorted(([one], [other]) => one - other)
    .map(([, each]) => each)
}

/**
 * The suite as `mise test` runs it: a lane for each folder under `tests/py/`,
 * long as the tests it holds, and a block in it for each module, long as the
 * module's tests, each block filling as a worker finishes it, the count of
 * tests passed climbing as they do. The blocks and the totals are the suite's
 * recorded run, whereas the order the modules finish in is illustrative.
 */
export const SuiteLanes = defineComponent({
  name: 'ReproduceSuiteLanes',

  setup() {
    const done = useCount(finished.length, TICK)
    const sum  = computed(() =>
      finished.slice(0, done.value).reduce((total, [folder, at]) => total + lanes[folder]!.modules[at]!, 0))
    return (): VNode => {
      const over  = done.value >= finished.length
      const parts = LANES({ over })
      return (
        <span class={parts.suite()}>
          <span class={parts.head()}>
            <span class={parts.run()}>{code('mise test')}</span>
            <span class={parts.count()}>
              <span class={parts.n()}>{TESTS.format(Math.round(data.passed * sum.value / weight))}</span>
              {` of ${TESTS.format(data.passed)} passed`}
            </span>
          </span>
          <span class={parts.lanes()}>
            {lanes.map(({ folder, modules }, at) => (
              <span class={parts.lane()}>
                <span class={parts.name()}>{folder}</span>
                <span class={parts.track()}>
                  <span class={parts.fill()} style={{ width: `${100 * sums[at]! / widest}%` }}>
                    {modules.map((count, module) => (
                      <span
                        class={LANES({ ran: ranks.get(`${at}:${module}`)! < done.value }).block()}
                        style={{ flexGrow: count }}
                      />
                    ))}
                  </span>
                </span>
                <span class={parts.mods()}>{modules.length}</span>
              </span>
            ))}
          </span>
          <span class={parts.foot()}>
            <span class={parts.total()}>{over ? `${TESTS.format(data.passed)} passed` : 'running'}</span>
            <span class={parts.key()}>a block is one module, long as its tests · illustrative</span>
          </span>
        </span>
      )
    }
  }
})
