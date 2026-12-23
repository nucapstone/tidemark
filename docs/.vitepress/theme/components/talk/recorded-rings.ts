import { type Wave, printed } from '../../../../classroom/presentations/corner/waves.ts'

/**
 * A slide's rings, a column for each field of a `Row`, born as hundredths of a
 * second since the wave before, stretch and light in hundredths, and the rest
 * as the row holds them.
 *
 * Each step keeps a drawn edge within half a screen pixel, 0.42 stage units on
 * a 1080-line screen, or is as fine as the fit: a hundredth of a second moves a
 * wave under half a pixel, well inside one of the video's 30 frames a second,
 * and a thickness in whole units moves either edge a quarter unit at most.
 */
type Columns = readonly (readonly number[])[]

/** Each slide's rings, in a chunk of its own read once they are asked for. */
const PARTS = import.meta.glob<Columns>('../../../lib/shared/talk/rings/*.json', {
  import: 'default'
})

const loaded = new Map<number, Promise<readonly Wave[]>>()

/** The waves the columns hold, each printed whole. */
function unpack([since, ...fields]: Columns): Wave[] {
  let born = 0
  return since!.map((gap, n) => {
    const [angle, span, thick, reach, stretch, tone, light, levels] = fields.map(column => column[n]!)
    born += gap
    return printed([born / 100, angle!, span!, thick!, reach!, stretch! / 100, tone!, light! / 100, levels!])
  })
}

/**
 * The recorded rings of the slide at `index`, read once for every caller, a
 * failed read dropped for the next.
 */
export function ringsOf(index: number): Promise<readonly Wave[]> {
  let waves = loaded.get(index)
  if (!waves) {
    waves = PARTS[`../../../lib/shared/talk/rings/${index}.json`]!().then(unpack)
    loaded.set(index, waves)
    waves.catch(() => loaded.delete(index))
  }
  return waves
}
