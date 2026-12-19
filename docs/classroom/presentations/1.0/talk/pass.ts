import narrated   from '../../../../.vitepress/lib/rendered/talk.json' with { type: 'json' }
import { Gauged } from '../../../../.vitepress/lib/shared/heights/gauged.ts'

/**
 * The pass the talk narrates, pass 520 of cycle 11 at Bar Harbor, as
 * `docs:render` writes it from the pass `Example.TALK` in
 * `tidemark.sources.swot.example` names, read as the heights widget reads
 * each gauge's pass.
 */
export const NARRATED = new Gauged(narrated)
