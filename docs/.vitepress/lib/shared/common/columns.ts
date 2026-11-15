import { cumsum } from 'd3-array'

/**
 * A table written one list per field, as each rendered table the site imports
 * is written, each list holding that field of every row in order.
 */
export type Columns<Row> = { readonly [Field in keyof Row]: readonly Row[Field][] }

/**
 * Reads the rows of a table written one list per field, each row taking the
 * entry at its own place in every list.
 */
export function rowsOf<Row extends object>(columns: Columns<Row>): Row[] {
  const fields = Object.keys(columns) as (keyof Row)[]
  return Array.from(columns[fields[0]!] ?? [], (_, index) =>
    Object.fromEntries(fields.map(field => [field, columns[field][index]])) as Row)
}

/**
 * Reads each number written as its difference from the number before it back
 * into the number itself, the first standing as written.
 */
export const summed = (steps: readonly number[]): number[] => Array.from(cumsum(steps))
