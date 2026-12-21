import { LISTED, fedBy, number, partsOf } from './fields.ts'
import { DATA, type Datum, type Stamped, type Visual } from './schemas.ts'

/**
 * One check a replay ran inside the clone, or the update of the samples table
 * it ran there first, by its command, whether it passed, and each line it
 * printed.
 */
interface Check {
  command: string
  lines: readonly string[]
  passed: boolean
}

/**
 * Each check a replay runs inside the clone, as `site:replay` names each.
 */
type CheckName = 'compare' | 'measure' | 'render' | 'schedule' | 'snapshots'

/**
 * One file that differs between the rebuild and the release's own site, which
 * sites hold it, and each visual it feeds.
 */
interface Differing {
  file: string
  held: 'both' | 'rebuilt' | 'released'
  visuals: readonly string[]
}

/**
 * How the rebuilt tables of one data check stand against the ones the release
 * ships, as `site:replay` judges them.
 */
type Verdict = 'erratum' | 'exact' | 'failed' | 'numerical'

/**
 * The file `site:replay` writes what a replay found into beside the rebuild,
 * which the sandbox reads at the same address beneath the site's base.
 */
export const REPLAY = 'replay.json'

/**
 * What one replay found, as `site:replay` writes it into `REPLAY` beside the
 * rebuild: the tag it replayed, or none for the working tree, the commit it
 * built, the release whose site it compared the rebuild with, each check, or
 * the update of the samples table alone where that update failed, the verdict
 * on each data check it verified, and how the rebuild's files compared with
 * that site's, the release and the comparison both none where it has no
 * release's site to compare with.
 */
export interface Replayed {
  checks: Readonly<Partial<Record<CheckName, Check>> & { catalog?: Check; samples?: Check }>
  commit: string
  compared: { differ: readonly Differing[]; same: number } | null
  release: string | null
  tag: string | null
  verification?: { checks: Readonly<Partial<Record<CheckName, { verdict: Verdict }>>> }
}

/**
 * What a replay found for one side of a visual, as the mark the sandbox sets
 * beside it, the word its chip reads, and a sentence saying it.
 */
export interface Found {
  mark: 'catalog' | 'differs' | 'matched' | 'none'
  says: string
  word: string
}

/**
 * What the replay found for a visual's data: whether the release's parts
 * rebuilt the tables behind the file it reads and matched the ones the package
 * ships, exactly, within the numerical limits, or with the audited correction,
 * that a failed update of the samples table left them unchecked, or that the
 * file is drawn from the station catalog the release's package ships, which
 * the replay reads as the release holds it.
 *
 * Args:
 *   visual   : The visual.
 *   replayed : What the replay found, or nothing where no replay ran.
 */
export function dataFound(visual: Stamped, replayed: Replayed | null): Found {
  const fed = fedBy(visual)
  const { command, parts } = DATA[fed]
  if (Object.keys(parts).length === 0) {
    return {
      mark: 'catalog',
      says:
        `It reads \`${fed}\`, which \`docs:render\` writes from the station catalog the release’s package ships, ` +
        'so the replay reads it as the release holds it.',
      word: 'As shipped'
    }
  }
  if (replayed === null) return none(fed)
  const check = replayed.checks[command as CheckName]
  if (check === undefined) {
    return {
      mark: 'none',
      says:
        'samples' in replayed.checks && replayed.checks.samples !== undefined && !replayed.checks.samples.passed
          ? `This replay checked no table behind \`${fed}\`, since \`${replayed.checks.samples.command}\` ` +
            'failed before any check started.'
          : `This replay checked no table behind \`${fed}\`.`,
      word: 'Not checked'
    }
  }
  const { lines, passed } = check
  const verdict = replayed.verification?.checks[command as CheckName]?.verdict
  if (passed && (verdict === 'erratum' || verdict === 'numerical')) return VERIFIED[verdict]
  return passed
    ? {
        mark: 'matched',
        says:
          `Rebuilt from the ${number(partsOf(fed))} SWOT parts \`parts.json\` records, each table behind \`${fed}\` ` +
          'matches the one the package ships.',
        word: 'Matches'
      }
    : {
        mark: 'differs',
        says: `Rebuilt from the parts \`parts.json\` records, a table behind \`${fed}\` reads differently, since ${LISTED.format(lines)}.`,
        word: 'Differs'
      }
}

/**
 * What the sandbox says for a visual's data where no replay ran beside the
 * build, naming the command that runs one.
 */
const none = (datum: Datum): Found => ({
  mark: 'none',
  says:
    `No replay ran beside this build, so nothing has rebuilt \`${datum}\` or compared the files it feeds yet, ` +
    'which `tidemark replay <tag>` does for a release.',
  word: 'Not replayed'
})

/**
 * What the sandbox says for a visual's data where its check passed on the
 * replay's verdict rather than on an exact match.
 */
const VERIFIED: Readonly<Record<'erratum' | 'numerical', Found>> = {
  erratum: {
    mark: 'matched',
    says:
      'The original check differed. The rebuilt tables agree with the audited correction for the coastal ' +
      'samples in 1.3.0 that Linux and macOS select differently.',
    word: 'With correction'
  },
  numerical: {
    mark: 'matched',
    says: 'The original check differed only within the numerical limits for these measurements.',
    word: 'Within limits'
  }
}

/**
 * How a sentence says a file differs, by the sites holding it, for one file
 * and for several.
 */
const WORDED: Readonly<Record<Differing['held'], readonly [string, string]>> = {
  both: ['differs from', 'differ from'],
  rebuilt: ['is not in', 'are not in'],
  released: ['is in', 'are in']
}

/**
 * What the replay found for the files a visual's build feeds: whether each of
 * them matched the release's own site byte for byte.
 *
 * Args:
 *   visual   : The visual.
 *   replayed : What the replay found, or nothing where no replay ran.
 */
export function pageFound(visual: Visual, replayed: Replayed | null): Found {
  if (replayed === null) {
    return {
      mark: 'none',
      says: 'No replay ran beside this build, so no file of it has been compared.',
      word: 'Not replayed'
    }
  }
  if (replayed.compared === null) {
    return {
      mark: 'none',
      says: 'This replay has no release’s site to compare this build with, so no file of it has been compared.',
      word: 'Not compared'
    }
  }
  const { release } = replayed
  const fed = replayed.compared.differ.filter(each => each.visuals.includes(visual.key))
  const clauses = Object.entries(WORDED).flatMap(([held, [one, many]]) => {
    const files = fed.filter(each => each.held === held).map(each => `\`${each.file}\``)
    return files.length === 0
      ? []
      : [
          `${LISTED.format(files)} ${files.length === 1 ? one : many} release ${release}’s site${held === 'released' ? ' alone' : ''}`
        ]
  })
  return clauses.length === 0
    ? { mark: 'matched', says: `Every file it feeds matches release ${release}’s site byte for byte.`, word: 'Same' }
    : { mark: 'differs', says: `${LISTED.format(clauses)}.`, word: 'Differs' }
}

/**
 * What the last replay found for a visual, as the rows the glass names it in,
 * each beside the word its row reads: what rebuilding its data found and what
 * comparing the files it feeds found, or one row alone where no replay ran
 * and its data waits on one.
 *
 * Args:
 *   visual   : The visual.
 *   replayed : What the replay found, or nothing where no replay ran.
 */
export function findingsOf(visual: Stamped, replayed: Replayed | null): (readonly [string, Found])[] {
  const data = dataFound(visual, replayed)
  return replayed === null && data.mark === 'none'
    ? [['Replay', data]]
    : [
        ['Rebuild', data],
        ['Files', pageFound(visual, replayed)]
      ]
}
