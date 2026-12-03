import { describe, expect, it } from 'vitest'

import { states }   from '../../../../../../docs/classroom/presentations/1.0/slides/reductions.ts'
import { NARRATED } from '../../../../../../docs/classroom/presentations/1.0/talk/pass.ts'
import * as pass    from '../../../../../../docs/.vitepress/lib/shared/heights/pass.ts'

describe('slide 6’s reductions', () => {
  it.each(states().map((state, beat) => ({ beat, state })))(
    'holds one moment for each sample beat $beat takes away, sorted from the first to go',
    ({ state }) => {
      expect([...state.leaving]).toStrictEqual([...state.leave.values()].toSorted((one, other) => one - other))
    }
  )

  it.each(states().map((state, beat) => ({ beat, state })))(
    'reduces on beat $beat as a fresh reduction of the beat’s usable samples does, its bootstrap aside',
    ({ state }) => {
      expect(state.red).toStrictEqual({
        ...pass.reduced([...state.usable], state.step.reduction, 0),
        bootstrap: expect.any(Number)
      })
    }
  )

  it('makes one reduction for each setting its beats take, which the beats repeating it share', () => {
    const made  = states()
    const steps = new Set(made.map(state => JSON.stringify(state.step)))
    expect(new Set(made.map(state => state.red)).size).toBe(steps.size)
  })

  it('reads on its second beat the reduction `NARRATED.reductionOf` holds for the defaults with no coast filter', () => {
    expect(states()[1]!.red).toBe(NARRATED.reductionOf({ ...NARRATED.defaults, coast: 0 }))
  })

  it('narrows from its third beat on at the coast distance `tidemark run` takes by default', () => {
    expect(states().slice(2).filter(state => state.step.coast !== NARRATED.defaults.coast)).toStrictEqual([])
  })

})

describe('slide 6’s narrated figures', () => {
  it('draws pass 520 of cycle 11 at Bar Harbor, measured on 4 March 2024', () => {
    expect(NARRATED.pass).toMatchObject({ cycle: 11, day: '2024-03-04', gauge: 'Bar Harbor', number: 520 })
  })

  it.each([
    { beat: 0, count: 3228, held: 'within', what: 'within 10 km' },
    { beat: 1, count: 882, held: 'within', what: 'within 5 km' },
    { beat: 2, count: 748, held: 'usable', what: 'usable out to sea of the coastline' },
    { beat: 4, count: 704, held: 'kept', what: 'kept once clipped at two spreads' }
  ] as const)('counts on beat $beat the $count samples $what the talk narrates', ({ beat, count, held }) => {
    expect(states()[beat]![held].size).toBe(count)
  })

  it.each([
    { name: 'bootstrap', written: '0.61 cm' },
    { name: 'analytic', written: '0.47 cm' },
    { name: 'swot', written: '0.14 cm' }
  ] as const)('states the $name uncertainty the talk narrates, $written', ({ name, written }) => {
    expect(pass.centimeters(states().at(-1)!.red[name])).toBe(written)
  })
})
