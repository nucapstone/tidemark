import roles from '../../rendered/roles.json' with { type: 'json' }

import type { Pair } from './palette.ts'

export type RoleName = keyof typeof roles.pairs

/**
 * A role holding one palette color per scheme, beside whether it is a ground,
 * a mark, or words, as its type in `tidemark.site.identity.schemas` declares.
 */
interface Kinded extends Pair {
  kind : 'ground' | 'mark' | 'text'
}

export const ROLES = roles.pairs as Record<RoleName, Kinded>
export const SHOWN = roles.shown as Record<keyof typeof roles.shown, Pair>
