import { Route, type Stop } from './route.ts'
import type { StepName }    from './steps.ts'

/**
 * What holds for one gauge as the fetch reaches it. `holds` is whether files
 * are saved for it already, `refresh` whether the run was started with
 * `--refresh`, `due` whether its small files are due a join, `changed` whether
 * the dataset publishes other columns than last time, `refused` whether the
 * ERDDAP refused the request for its tallies, `differs` whether any month's
 * tally differs from what is saved, and `empty` whether the readings asked for
 * came back empty.
 */
export interface Facts {
  changed : boolean
  differs : boolean
  due     : boolean
  empty   : boolean
  holds   : boolean
  refresh : boolean
  refused : boolean
}

/**
 * A step a reader may answer, which reads one fact.
 */
export type Question = keyof typeof ASKED

/**
 * The fact each question a reader may answer reads, beside the value of that
 * fact that answers yes. Whether readings are saved from an earlier fetch
 * follows from the answers above it, so no reader answers it.
 */
const ASKED = {
  accepted : { fact: 'refused', yes: false },
  differs  : { fact: 'differs', yes: true  },
  refresh  : { fact: 'refresh', yes: true  },
  returned : { fact: 'empty',   yes: false },
  same     : { fact: 'changed', yes: false },
  saved    : { fact: 'holds',   yes: true  },
  small    : { fact: 'due',     yes: false }
} as const satisfies Readonly<Record<string, { fact: keyof Facts, yes: boolean }>>
/**
 * What holds on an everyday rerun, where every question answers yes but
 * whether the run was started with `--refresh`.
 */
export const EVERYDAY: Readonly<Facts> = {
  changed : false,
  differs : true,
  due     : false,
  empty   : false,
  holds   : true,
  refresh : false,
  refused : false
}

/**
 * Whether a step is one a reader may answer.
 */
export const askable = (step: StepName): step is Question => Object.hasOwn(ASKED, step)

/**
 * What holds for one gauge, and the route those facts send the fetch down, as
 * `ErddapSeries.fetch` takes it. A run with `--refresh` counts only where files are
 * saved already.
 */
export class Situation {
  readonly facts: Readonly<Facts>

  constructor(facts: Readonly<Facts> = EVERYDAY) {
    this.facts = { ...facts, refresh: facts.holds && facts.refresh }
  }

  /**
   * Whether the gauge stands as it does on an everyday rerun.
   */
  get everyday(): boolean {
    return Object.entries(EVERYDAY).every(([fact, value]) => this.facts[fact as keyof Facts] === value)
  }

  /**
   * Every step the fetch takes for this gauge.
   *
   * A first fetch, a run with `--refresh`, and a columns change found before a
   * join or after a refused query each read the whole series, the first two
   * asking which columns the dataset publishes on the way. An answer holding
   * no reading leaves the saved readings as they are wherever the directory
   * still holds some, which a columns change has emptied.
   */
  get route(): Route {
    const stops: Stop[] = [{ seat: 'look', step: 'look' }]
    const act           = (step: StepName, seat: string = step): void => { stops.push({ seat, step }) }
    const ask           = (step: Question, seat: string = step): boolean => {
      const yes = this.answers(step)
      stops.push({ seat, step, yes })
      return yes
    }
    const land = (kept: boolean): Route => {
      if (ask('returned')) act('save')
      else {
        stops.push({ seat: 'earlier', step: 'earlier', yes: kept })
        act(kept ? 'keep' : 'save')
      }
      return new Route(stops)
    }
    const whole = (kept: boolean): Route => {
      act('whole')
      return land(kept)
    }

    if (!ask('saved') || ask('refresh')) {
      act('columns', 'columns-whole')
      return whole(this.facts.holds)
    }
    if (!ask('small')) {
      act('columns', 'columns-join')
      if (!ask('same', 'same-join')) return whole(false)
      act('join')
    }
    act('months')
    if (!ask('accepted')) {
      act('columns', 'columns-refused')
      if (!ask('same', 'same-refused')) return whole(false)
      act('fail')
      return new Route(stops)
    }
    if (!ask('differs')) {
      act('keep')
      return new Route(stops)
    }
    act('days')
    act('readings')
    return land(true)
  }

  /**
   * Reads the answer a question gives for this gauge.
   */
  answers(question: Question): boolean {
    const { fact, yes } = ASKED[question]
    return this.facts[fact] === yes
  }

  /**
   * The same gauge with `question` answered the other way.
   */
  flipped(question: Question): Situation {
    const { fact } = ASKED[question]
    return new Situation({ ...this.facts, [fact]: !this.facts[fact] })
  }

  /**
   * The route from the question at `seat` on, once it answers `yes`, which is
   * this gauge's own route where the question answers that way already or no
   * reader answers it, and empty where the route never reaches the seat.
   */
  onward(seat: string, yes: boolean): Route {
    const route = this.route
    const step  = route.stops.find(stop => stop.seat === seat)?.step
    const taken = step && askable(step) && route.answer(seat) !== yes ? this.flipped(step).route : route
    return taken.from(seat)
  }
}
