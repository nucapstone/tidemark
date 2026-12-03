import { PassAcross }     from '../../../../docs/.vitepress/theme/components/findings/crossing.tsx'
import { CycleSlots }     from '../../../../docs/.vitepress/theme/components/findings/cycles.tsx'
import { GaugeGrouped }   from '../../../../docs/.vitepress/theme/components/findings/gauge.tsx'
import { ChangeJumps }    from '../../../../docs/.vitepress/theme/components/findings/jumps.tsx'
import { PassLanes }      from '../../../../docs/.vitepress/theme/components/findings/lanes.tsx'
import { LooksKept }      from '../../../../docs/.vitepress/theme/components/findings/looks.tsx'
import { SpreadRings }    from '../../../../docs/.vitepress/theme/components/findings/rings.tsx'
import { GaugeResiduals } from '../../../../docs/.vitepress/theme/components/residuals/residuals.tsx'

/**
 * Every figure drawing gauges a reader presses, under the marks naming them.
 */
export const FIGURES = [
  { figure: PassAcross, marks: '[data-part=bar]', name: 'a bar across the gauges' },
  { figure: PassLanes, marks: '[data-visual=lanes] g', name: 'a dot on the lanes' },
  { figure: ChangeJumps, marks: '[data-part=row]', name: 'a row of the jump at each gauge' },
  { figure: SpreadRings, marks: '[data-part=gauge]', name: 'a gauge’s ring on the coast' },
  { figure: GaugeResiduals, marks: '[data-part=row]', name: 'a row of every gauge’s offset' },
  { figure: LooksKept, marks: 'svg[role=list] [data-station]', name: 'a row of the looks at each gauge' },
  { figure: CycleSlots, marks: '[data-slot] svg [data-station]', name: 'a dot on the strip of a cycle’s gauges' }
]

/**
 * Every Findings figure drawing passes a reader presses, under the runs of
 * marks naming them, each run one stop of the Tab key.
 */
export const PASSES = [
  { figure: GaugeGrouped, name: 'a dot on one gauge’s charts', runs: 'svg[role=group]:has([data-pass])' },
  { figure: PassAcross, name: 'a stem along time', runs: 'svg[role=group]:has([data-part=stem])' }
]
