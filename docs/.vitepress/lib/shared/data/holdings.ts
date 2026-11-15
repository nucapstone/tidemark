import rendered        from '../../rendered/holdings.json' with { type: 'json' }
import { rowsOf }      from '../common/columns.ts'
import type { Length } from '../drawing/paint.ts'
import { addressOf }   from '../site/routes.ts'

/**
 * One code a QARTOD column holds, meaning its number, the word the NERACOOS
 * ERDDAP names it by, the name the U.S. IOOS manual on QARTOD's flags gives
 * it, and the manual's definition of it, beside what it says of the reading it
 * sits beside, which is that a test graded the reading, that no test graded
 * it, or that there is no reading.
 */
export interface Code {
  code    : number
  grading : string
  manual  : string
  meaning : string
  says    : string
}

/**
 * One column of a table the project keeps, meaning its name, what it holds,
 * the service that fills it wherever the table's schema names one, and how a
 * granule of each level holds it wherever the schema says.
 */
export interface Column {
  holds   : string
  name    : string
  filled? : string
  held?   : { l2?: string, l3?: string }
}

/**
 * One kind of data the project keeps, meaning what it is built from, how a
 * clone comes to hold it and where, what it holds, its name in the form it
 * takes opening a sentence and partway through one, the page that explains it
 * and that page's title, the commands a reader runs for it, whether the
 * package ships it, the side of the comparison it serves, and each table it is
 * kept as.
 */
export interface Holding {
  built   : readonly string[]
  held    : string
  holds   : string
  key     : string
  name    : string
  named   : string
  page    : string
  place   : string
  runs    : readonly string[]
  ships   : boolean
  side    : string
  tables  : readonly Kept[]
  title   : string
}

/**
 * One table a kind of data is kept as, meaning the codes a QARTOD column of it
 * holds, its columns, and the schema it is checked against.
 */
interface Kept {
  codes   : readonly Code[]
  columns : readonly Column[]
  schema  : string
}

/**
 * One service a kind of data is built from, meaning its short name as the
 * glossary spells it, its name in the form it takes partway through a
 * sentence, the commands a reader runs that read it, the `source` the station
 * catalog writes on each row it supplies, where it supplies rows, and how the
 * project reaches it.
 */
export interface Publisher {
  key     : string
  name    : string
  runs    : readonly string[]
  stamp   : string
  source? : string
}

/**
 * One table the Data pages and the pass schedule set out, meaning the heading
 * its section opens on and that section's anchor, whether the heading names
 * the file the table is kept in, how many columns it holds, which columns the
 * tables join on it holds, the page setting it out, what one of its rows is,
 * and the schema it is checked against.
 */
export interface Table {
  anchor  : string
  code    : boolean
  columns : number
  keys    : readonly string[]
  page    : string
  row     : string
  schema  : string
  title   : string
}

/**
 * Every kind of data the project keeps, the gauge's side first, as
 * `Holdings.shipped` in `tidemark.site.docs.holdings` declares them.
 */
export const HOLDINGS: readonly Holding[] = rowsOf(rendered.holdings)
/**
 * Every service a kind of data is built from.
 */
export const PUBLISHERS: readonly Publisher[] = rendered.publishers
/**
 * Every table the Data pages and the pass schedule set out, in the order of
 * the kinds of data and, within one, of the page setting them out.
 */
export const TABLES: readonly Table[] = rendered.tables
/**
 * What each column the tables join on holds where it joins one table to
 * another, under its name, the gauge's key first, as its schema declares it.
 */
export const TOLD: ReadonlyMap<string, string> = new Map(rendered.joins.map(join => [join.name, join.holds] as const))
/**
 * The columns the tables join on, the gauge's key first.
 */
export const JOINS: readonly string[] = [...TOLD.keys()]
/**
 * Every code a QARTOD column holds, in the order of the codes.
 */
export const CODES: readonly Code[] = HOLDINGS.flatMap(({ tables }) => tables.flatMap(({ codes }) => codes))
/**
 * The key of every kind of data the project keeps, which tells a kind of data
 * from a service one is built from.
 */
export const KEPT: ReadonlySet<string> = new Set(HOLDINGS.map(holding => holding.key))
/**
 * The length each of the two kinds of data the sum adds supplies, under the
 * kind's key.
 */
export const ADDS: Readonly<Record<string, Length>> = { passes: 'h', series: 'd' }
/**
 * Every kind of data the project keeps, the two the sum adds first.
 */
export const ADDS_FIRST: readonly Holding[] = HOLDINGS.toSorted((one, other) => Number(other.key in ADDS) - Number(one.key in ADDS))

/**
 * The kind of data the site files under `key`.
 */
export const holdingOf = (key: string): Holding => HOLDINGS.find(one => one.key === key)!
/**
 * Every service `holding` is built from, in the order the services stand.
 */
export const servicesOf = (holding: Holding): Publisher[] =>
  PUBLISHERS.filter(({ key }) => holding.built.includes(key))
/**
 * Every table holding the column `key`, which joins each to the others.
 */
export const holdersOf = (key: string): Table[] => TABLES.filter(table => table.keys.includes(key))
/**
 * Every table the page at `page` sets out, in the order it sets them out.
 */
export const tablesOn = (page: string): Table[] => TABLES.filter(table => table.page === page)
/**
 * The address of the section setting out `table`, beneath the site's base.
 */
export const routeOf = (table: Table): string => `/${addressOf(table.page)}#${table.anchor}`
