import type { Entry } from '../shared/site/content-schemas.ts'
import { GLOSSARY }   from './entries.ts'

/**
 * Every spelling a page may write, pointing at the entry it belongs to, with
 * the longest first so a phrase always wins over the shorter one inside it.
 *
 * Args:
 *   glossary: The entries to read, which the site's own are the default for.
 *
 * Raises:
 *   Error: Where two entries claim one spelling, since the match would be
 *     decided by order.
 */
export function phrases(glossary: Record<string, Entry> = GLOSSARY): Map<string, string> {
  const claimed = new Map<string, string>()

  for (const [term, entry] of Object.entries(glossary)) {
    for (const spelling of [term, ...entry.aliases ?? []]) {
      const owner = claimed.get(spelling)
      if (owner !== undefined && owner !== term) {
        throw new Error(`${spelling} is claimed by both ${owner} and ${term}`)
      }
      claimed.set(spelling, term)
    }
  }

  return new Map([...claimed].toSorted(([one], [other]) => other.length - one.length))
}
