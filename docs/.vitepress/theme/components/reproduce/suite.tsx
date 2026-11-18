import { tv }                                    from 'tailwind-variants/lite'
import { type VNode, computed, defineComponent } from 'vue'

import { useCount } from '../../../lib/shared/reproduce/counting.ts'
import { PHASES }   from '../../../lib/shared/reproduce/script.ts'
import { code }     from './parts.tsx'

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
 * What the setup script's own run of the suite reported.
 */
const RAN = { deselected: 27, passed: 6090, workers: 10 } as const
/**
 * The test functions in each module of each folder under `tests/`, as the
 * tree holds them, the folders by size.
 */
const SUITE: readonly { folder: string, modules: readonly number[] }[] = [
  {
    folder  : 'sources',
    modules : [
      5, 17, 2, 3, 45, 17, 14, 3, 11, 55, 112, 8, 2, 7, 5, 6, 53, 2, 41, 2, 41, 5, 20, 10,
      15, 22, 25, 92, 47
    ]
  },
  {
    folder  : 'site',
    modules : [29, 10, 5, 21, 4, 15, 31, 16, 4, 4, 19, 16, 12, 8, 11, 4, 30, 38, 8, 41, 12, 24]
  },
  {
    folder  : 'tooling',
    modules : [
      6, 5, 12, 4, 1, 5, 2, 64, 36, 1, 5, 28, 1, 7, 8, 7, 3, 1, 3, 6, 8, 2, 2, 1, 25, 1,
      5, 9, 23, 10, 10, 4, 16, 5, 4
    ]
  },
  {
    folder  : 'analysis',
    modules : [17, 5, 12, 12, 4, 8, 8, 9, 10, 25, 12, 2, 15, 7, 6, 10, 3, 33, 46, 6, 17, 15, 5]
  },
  { folder: 'hooks', modules: [15, 6, 11, 11, 8, 2, 5, 9, 14, 27, 3, 14, 21, 13, 13, 16, 7, 1] },
  {
    folder  : 'tasks',
    modules : [
      5, 4, 3, 2, 1, 6, 2, 2, 4, 1, 4, 4, 10, 1, 7, 5, 5, 9, 25, 6, 1, 4, 21, 7, 21, 8,
      10
    ]
  },
  { folder: 'drafts', modules: [27, 2] },
  { folder: 'project', modules: [1, 1, 9, 5] }
]
/**
 * Sets a count of tests with its thousands grouped.
 */
const TESTS = new Intl.NumberFormat('en-US')
/**
 * The milliseconds between one module finishing and the next.
 */
const TICK = 34
/**
 * How long the suite took in the setup script's own run.
 */
const took = PHASES.find(step => step.label === 'Tests')!.took
/**
 * The tests each folder holds, all of them together, and the most any one
 * folder holds, which sets the longest lane.
 */
const sums   = SUITE.map(({ modules }) => modules.reduce((sum, count) => sum + count, 0))
const weight = sums.reduce((sum, count) => sum + count, 0)
const widest = Math.max(...sums)
/**
 * Every module as its folder and its place in it, in the order the workers
 * finish them, a fixed shuffle, so every render finishes them alike.
 */
const finished: readonly (readonly [number, number])[] = shuffled(
  SUITE.flatMap(({ modules }, folder) => modules.map((_, at) => [folder, at] as const))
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
 * The suite as `mise test` runs it: a lane for each folder under `tests/`,
 * long as the tests it holds, and a block in it for each module, long as the
 * module's tests, each block filling as a worker finishes it, the count of
 * tests passed climbing as they do. The blocks are the tree's own modules and
 * the totals the setup script's own run, whereas the order the modules finish
 * in is illustrative.
 */
export const SuiteLanes = defineComponent({
  name: 'ReproduceSuiteLanes',

  setup() {
    const done = useCount(finished.length, TICK)
    const sum  = computed(() =>
      finished.slice(0, done.value).reduce((total, [folder, at]) => total + SUITE[folder]!.modules[at]!, 0))
    return (): VNode => {
      const over  = done.value >= finished.length
      const parts = LANES({ over })
      return (
        <span class={parts.suite()}>
          <span class={parts.head()}>
            <span class={parts.run()}>
              {code('mise test')}<span class='caps'>{`${RAN.workers} workers`}</span>
            </span>
            <span class={parts.count()}>
              <span class={parts.n()}>{TESTS.format(Math.round(RAN.passed * sum.value / weight))}</span>
              {` of ${TESTS.format(RAN.passed)} passed`}
            </span>
          </span>
          <span class={parts.lanes()}>
            {SUITE.map(({ folder, modules }, at) => (
              <span class={parts.lane()}>
                <span class={parts.name()}>{`tests/${folder}`}</span>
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
            <span class={parts.total()}>{over ? `${TESTS.format(RAN.passed)} passed` : 'running'}</span>
            <span>{`${RAN.deselected} deselected`}</span>
            <span>{over ? took : '…'}</span>
            <span class={parts.key()}>a block is one module, long as its tests · illustrative</span>
          </span>
        </span>
      )
    }
  }
})
