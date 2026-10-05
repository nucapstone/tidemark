/**
 * The formatter for each way a sentence joins a list, by `and` or by `or`
 * before its last word.
 */
const LISTS = {
  conjunction : new Intl.ListFormat('en-US', { type: 'conjunction' }),
  disjunction : new Intl.ListFormat('en-US', { type: 'disjunction' })
}

/**
 * Joins `words` the way a sentence lists them, two by `and` and three or more
 * by commas with `and` before the last, where a disjunction takes `or` in
 * place of `and`.
 */
export const listed = (words: readonly string[], type: keyof typeof LISTS = 'conjunction'): string =>
  LISTS[type].format(words)
