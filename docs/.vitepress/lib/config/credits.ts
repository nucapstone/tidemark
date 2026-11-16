import shipped from '../rendered/credits.json' with { type: 'json' }

import type { Kind }     from '../shared/data/credits.ts'
import type { Credited } from '../shared/site/content-schemas.ts'
import { rendering }     from './rendering.ts'

/**
 * Renders each source's citation and acknowledgment as the site renders a
 * page's words, the acknowledgment falling back to the sentence naming who
 * produced the data where the terms ask for none, beside the kinds and the
 * short name and year of each source `docs:render` writes from
 * `docs/licenses.toml`, and what each sealed source's badge says Tidemark
 * changed the same way.
 *
 * Args:
 *   srcDir: The folder the site's pages sit in.
 */
export const creditedOf = (srcDir: string): Promise<Credited> => rendering(srcDir, md => ({
  kinds   : shipped.kinds as Kind[],
  seals   : shipped.seals.map(seal => ({ ...seal, changed: md.renderInline(seal.changed) })),
  sources : shipped.sources.map(({ acknowledgment, citation, key, kind, producer, short, year }) => ({
    acknowledgment : md.renderInline(acknowledgment ?? producer),
    citation       : md.renderInline(citation),
    key,
    kind           : kind as Kind,
    short,
    year
  }))
}))
