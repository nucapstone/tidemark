import fs from 'node:fs'

const DOCS = new URL('../../../../docs/', import.meta.url)

/**
 * The figures `pattern` captures in the page at `path` under `docs/`, their
 * thousands separators dropped.
 */
export function figures(path: string, pattern: RegExp): number[] {
  return pattern
    .exec(fs.readFileSync(new URL(path, DOCS), 'utf8'))!
    .slice(1)
    .map(figure => Number(figure.replaceAll(',', '')))
}
