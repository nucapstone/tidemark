import { STEPS }                      from '../analysis/graph.ts'
import { type Option, SUBCOMMANDS }   from './commands.ts'
import * as sentences                 from './sentences.ts'
import * as gauges                    from '../gauges/map/stations.ts'
import studies                        from '../../rendered/studies.json' with { type: 'json' }
import talks                          from '../../rendered/talks.json' with { type: 'json' }

/**
 * One value a reader can pick, where `value` is the word the line takes,
 * `names` what the value's row calls it, and `readings` what the foot beneath
 * the rows says of it, each list running from its longest form to its
 * shortest so the row and the foot show the longest that fits whole.
 */
export interface Reading {
  names    : readonly string[]
  readings : readonly string[]
  value    : string
}

/**
 * One study `references.bib` holds, as the render task writes it.
 */
interface Study {
  authors : string
  journal : string | null
  key     : string
  title   : string
  year    : string
}

// No cast, so a field the render task stops writing fails to compile here.
const STUDIES: readonly Study[] = studies

/**
 * The words before a sentence's first comma, closed on a period, which is the
 * shortest reading a longer sentence keeps.
 */
const clauseOf = (text: string): string => `${text.split(/,\s/u)[0]!.replace(/\.$/u, '')}.`

/**
 * One gauge as its row and the foot read it. The row names the place and the
 * town, then the place alone, then the place with its middle clause dropped,
 * with the sensor added where two gauges share one name. The foot says what
 * kind of gauge it is and who runs it, naming a gauge with no maker for its
 * operator alone, then whether its vertical reference is already established.
 */
function gaugeOf(station: gauges.Station, twins: ReadonlySet<string>): Reading {
  const { name: where, title: place } = gauges.namesOf(station)
  const twin   = twins.has(station.name) ? `, ${station.sensor ?? station.vendor}` : ''
  const maker  = station.vendor ?? station.operator
  const kind   = [maker, station.sensor].filter(Boolean).join(' ')
  const runs   = maker === station.operator ? '' : ` run by the ${station.operator}`
  const said   = `${where}, a ${kind} gauge${runs}.`
  const at     = place.split(' at ')
  const brief  = at.length > 2 ? `${at[0]} at ${at.at(-1)}` : place
  return {
    names    : [...new Set([`${where}${twin}`, `${place}${twin}`, `${brief}${twin}`])],
    readings : [...new Set([
      ...station.anchor ? [`${said} ${gauges.STANDING.anchor}`] : [],
      said,
      `${where}, a ${kind} gauge.`,
      `${where}.`
    ])],
    value    : station.station
  }
}

/**
 * The first sentence of `text`, closed on a period.
 */
const sentenceOf = (text: string): string => `${text.split(/(?<=\.)\s+/u)[0]!.replace(/\.$/u, '')}.`

/**
 * The summary of the subcommand named `name`.
 */
const summaryOf = (name: string): string =>
  SUBCOMMANDS.find(subcommand => subcommand.name === name)?.summary ?? ''

/**
 * One study as its row and the foot read it, the row naming its authors and
 * year and the foot its title, then the journal it appeared in where the
 * entry names one.
 */
function studyOf(study: Study): Reading {
  const by    = `${study.authors} ${study.year}`
  const title = /[!?]$/u.test(study.title) ? study.title : `${study.title}.`
  const [main = study.title] = study.title.split(': ')
  const where = study.journal ? `${by}, ${study.journal}.` : `${by}.`
  return {
    names    : [by],
    readings : [...new Set([`${title} ${where}`, title, `${main}.`, where])],
    value    : study.key
  }
}

/**
 * Every value a closed set offers, the row naming each as the sentence spells
 * it and the foot reading what the type the option reads says it means.
 *
 * Args:
 *   option : The option reading the closed set.
 *   labels : How the sentence spells a value it spells otherwise than the line.
 */
export const choices = (option: Option, labels: Readonly<Record<string, string>> = {}): Reading[] =>
  option.choices.map(value => {
    const meaning = option.readings[value]
    return { names: [labels[value] ?? value], readings: meaning ? [meaning, clauseOf(meaning)] : [], value }
  })

/**
 * The subcommands a reader runs at any time, named as the menu names them and
 * read by the first sentence of each one's summary.
 */
export const errands = (): Reading[] => sentences.ANYTIME.map(errand => ({
  names    : [errand.name],
  readings : [sentenceOf(summaryOf(errand.subcommand)), clauseOf(summaryOf(errand.subcommand))],
  value    : errand.subcommand
}))

/**
 * Every word a list offers for the argument `name` reads by position, which
 * are the gauges the station catalog lists in the order of their names, the
 * steps the analysis graph declares, the talks the package of talks holds,
 * and the studies the bibliography holds.
 */
export function listed(name: string): Reading[] {
  if (name === 'GAUGES') {
    const twins = new Set(
      gauges.STATIONS.map(station => station.name).filter((one, index, all) => all.indexOf(one) !== index)
    )
    return gauges.STATIONS.map(station => gaugeOf(station, twins))
  }
  if (name === 'STEPS') {
    return STEPS.map(step => ({
      names    : [step.name],
      readings : [sentenceOf(step.says), clauseOf(step.says)],
      value    : step.name
    }))
  }
  if (name === 'LEVELS') {
    return Object.entries(sentences.LEVELS).map(([value, level]) => ({
      names    : [level.name],
      readings : [level.says],
      value
    }))
  }
  if (name === 'NAME') {
    return talks.map(talk => ({
      names    : [talk],
      readings : [`The talk kept in docs/classroom/presentations/${talk}/.`, `The talk in ${talk}/.`],
      value    : talk
    }))
  }
  return name === 'KEYS' ? STUDIES.map(studyOf) : []
}

/**
 * Whether every word of `query` appears in what a reading holds, ignoring
 * case, so a reader finds a gauge by its town or a study by its journal.
 */
export function matches(reading: Reading, query: string): boolean {
  const held = [reading.value, ...reading.names, ...reading.readings].join(' ').toLowerCase()
  return query.toLowerCase().split(/\s+/u).filter(Boolean).every(word => held.includes(word))
}

/**
 * Every value a number's menu offers, largest first, each named and read as
 * `sentences.PRESETS` sets out.
 */
export const presets = (option: Option): Reading[] =>
  (sentences.PRESETS[option.name]?.values ?? []).toReversed().map(value => ({
    names    : [sentences.PRESETS[option.name]!.shown(value)],
    readings : [sentences.PRESETS[option.name]!.says(value)],
    value    : String(value)
  }))
