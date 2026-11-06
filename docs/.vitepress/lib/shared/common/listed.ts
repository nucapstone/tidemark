/**
 * The word for each count from none to nine, with `no` standing for none.
 */
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
/**
 * The formatter for each way a sentence joins a list, by `and` or by `or`
 * before its last word.
 */
const LISTS = {
  conjunction : new Intl.ListFormat('en-US', { type: 'conjunction' }),
  disjunction : new Intl.ListFormat('en-US', { type: 'disjunction' })
}

/**
 * Writes `count` with two figures at least, as a list counts its items.
 */
export const figures = (count: number): string => String(count).padStart(2, '0')

/**
 * Writes `count` in words from none to nine, and in figures past nine.
 */
export const inWords = (count: number): string => COUNTS[count] ?? String(count)

/**
 * Joins `words` the way a sentence lists them, two by `and` and three or more
 * by commas with `and` before the last, where a disjunction takes `or` in
 * place of `and`.
 */
export const listed = (words: readonly string[], type: keyof typeof LISTS = 'conjunction'): string =>
  LISTS[type].format(words)

/**
 * Joins `items` the way `listed` joins words, keeping each item as given and
 * writing the commas and the `and` or `or` between them, so items set in
 * markup of their own read as a sentence lists them.
 */
export const joined = <T>(items: readonly T[], type: keyof typeof LISTS = 'conjunction'): (string | T)[] =>
  LISTS[type].formatToParts(items.map((_, index) => String(index)))
    .map(part => part.type === 'element' ? items[Number(part.value)]! : part.value)
