/**
 * The steps `tidemark fetch gauges` can take for one gauge, each in the lane
 * where its work happens and in the words its box reads, with code set off in
 * backticks, as `Series.fetch` in `tidemark.gauges.series` takes them.
 */
export type Icon = (typeof ICONS)[number]

type Kind = (typeof KINDS)[number]

/**
 * One step, as whether it acts, asks, or ends the fetch, the lane it sits in,
 * the icon at the head of its box, and the lines its box reads.
 */
export interface Step {
  icon  : Icon
  kind  : Kind
  lines : readonly string[]
  where : Where
}

export type StepName = keyof typeof STEPS

export type Where = (typeof WHERE)[number]

const ICONS = ['ask', 'fail', 'join', 'keep', 'read', 'save', 'server', 'tally'] as const
const KINDS = ['act', 'ask', 'end'] as const
/**
 * What each lane's head names it.
 */
export const NAMED: Readonly<Record<Where, string>> = {
  disk   : 'On disk',
  erddap : 'At the ERDDAP',
  fetch  : 'The fetch decides'
}
export const STEPS = {
  accepted : ask('Did the ERDDAP', 'accept the request?'),
  columns  : act('erddap', 'server', 'Ask which columns', 'the dataset publishes'),
  days     : act('erddap', 'tally', 'Ask for each day’s', 'count and average'),
  differs  : ask('Does any month differ', 'from what is saved?'),
  earlier  : ask('Readings saved from', 'an earlier fetch?'),
  fail     : end('fetch', 'fail', 'Report this gauge', 'as failed'),
  join     : act('disk', 'join', 'Join the small files', 'into one'),
  keep     : end('disk', 'keep', 'Leave the saved', 'readings as they are'),
  look     : act('disk', 'read', 'Look at the files', 'saved for this gauge'),
  months   : act('erddap', 'tally', 'Ask for each month’s', 'count and average'),
  readings : act('erddap', 'server', 'Ask for the readings', 'of the days that differ'),
  refresh  : ask('Run with `--refresh`?'),
  returned : ask('Did any readings', 'come back?'),
  same     : ask('Same columns as', 'last time?'),
  save     : end('disk', 'save', 'Save what came back', 'into the gauge’s files'),
  saved    : ask('Anything saved for', 'this gauge already?'),
  small    : ask('Small files under', '30 days and 30 files?'),
  whole    : act('erddap', 'server', 'Ask for every reading', 'since 1970')
} satisfies Readonly<Record<string, Step>>
/**
 * The lanes from left to right, the files on disk, then what the fetch decides
 * between them, then what it asks the ERDDAP.
 */
export const WHERE = ['disk', 'fetch', 'erddap'] as const

function act(where: Where, icon: Icon, ...lines: string[]): Step {
  return { icon, kind: 'act', lines, where }
}

function ask(...lines: string[]): Step {
  return { icon: 'ask', kind: 'ask', lines, where: 'fetch' }
}

function end(where: Where, icon: Icon, ...lines: string[]): Step {
  return { icon, kind: 'end', lines, where }
}

/**
 * Splits a line of a step's words into its runs of prose and of code, the
 * code with its backticks left off.
 */
export const pieces = (line: string): { code: boolean, text: string }[] => line.split('`')
  .map((text, index) => ({ code: index % 2 === 1, text }))
  .filter(piece => piece.text)

/**
 * The words a step's box reads, as one sentence with the backticks around its
 * code left out, which a title and a screen reader read.
 */
export const spoken = (name: StepName): string => STEPS[name].lines.join(' ').replaceAll('`', '')
