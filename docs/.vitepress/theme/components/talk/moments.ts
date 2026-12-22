import type { FactChip } from './cues.ts'
import type { Chapter } from './stops.ts'

type Line = Chapter['lines'][number]

/** Where a fact is said: the sentence that holds it, cut around its phrase, and the second it starts. */
export interface Moment {
  readonly after: string
  readonly at: number
  readonly before: string
  readonly phrase: string
}

/** The second a letter of a caption line is said, placed by its share of the line. */
const spokenAt = (line: Line, letter: number): number =>
  line.at + ((line.end - line.at) * letter) / Math.max(1, line.words.length)

/** The count of a line's letters said by `time`, carried to the end of the word being said. */
export function heardTo(line: Line, time: number): number {
  if (time < line.at) return 0
  const share = Math.min(1, (time - line.at) / Math.max(0.001, line.end - line.at))
  const end = line.words.indexOf(' ', Math.floor(share * line.words.length))
  return end < 0 ? line.words.length : end
}

/** A chapter's caption lines joined into whole sentences. */
function sentences(chapter: Chapter): Line[][] {
  const out: Line[][] = []
  let run: Line[] = []
  for (const line of chapter.lines) {
    run.push(line)
    if (/[.?!]["”’)]?$/u.test(line.words)) {
      out.push(run)
      run = []
    }
  }
  if (run.length > 0) out.push(run)
  return out
}

/**
 * Finds the sentence that says one of a fact's phrases, looking first among the
 * sentences spoken during the beat. A fact no sentence holds stands at the
 * beat's start under the beat's name.
 */
export function momentOf(chapter: Chapter, beat: number, fact: FactChip): Moment {
  const from = chapter.beats[beat]!.globalAt
  const to = chapter.beats[beat + 1]?.globalAt ?? chapter.end
  const all = sentences(chapter)
  const near = all.filter(run => run.at(-1)!.end > from && run[0]!.at < to)
  for (const run of [...near, ...all]) {
    const text = run.map(line => line.words).join(' ')
    for (const phrase of fact.phrases) {
      const start = text.indexOf(phrase)
      if (start < 0) continue
      let passed = 0
      const line = run.find(each => {
        if (start <= passed + each.words.length) return true
        passed += each.words.length + 1
        return false
      })!
      return {
        after: text.slice(start + phrase.length),
        at: spokenAt(line, start - passed),
        before: text.slice(0, start),
        phrase
      }
    }
  }
  return { after: '', at: from, before: '', phrase: chapter.beats[beat]!.name }
}
