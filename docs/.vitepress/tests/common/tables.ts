import { HOLDINGS, type Kept } from '../../lib/shared/holdings.ts'

/**
 * Every table the project keeps, in the order the data tables page sets them
 * out.
 */
export const TABLES: readonly Kept[] = HOLDINGS.flatMap(holding => holding.tables)
