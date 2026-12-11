import '../../../../classroom/presentations/styles/stage/stage.css'

import { type Ref, onBeforeUnmount, onMounted, watch } from 'vue'

import { TALK }      from '../../../../classroom/presentations/1.0/talk/talk.ts'
import { Scene }     from '../../../../classroom/presentations/beats/scene.ts'
import { define }    from '../../../../classroom/presentations/stage/defs.ts'
import { ZOOM }      from '../../../../classroom/presentations/stage/schemas.ts'
import type { Stop } from '../../../lib/shared/talk/recording.ts'

/**
 * Whether the page already holds the drawing every slide's symbols and filters
 * are declared in, which a page declares once.
 */
let declared = false

/**
 * Draws the slide of `stop` in the frame `host` names, as the talk's own
 * step-through draws it at that beat, and moves it to each stop `stop` takes
 * on: a beat of the slide on show stepped to with its own easing while
 * `instant` is false, and a slide not on show drawn afresh at its beat,
 * the one before it taken down.
 *
 * Args:
 *   host    : The frame the slide is drawn in.
 *   stop    : The slide and beat to show.
 *   instant : Whether a beat is set at once rather than eased into place.
 */
export function useStage(host: Ref<HTMLElement | undefined>, stop: () => Stop, instant: () => boolean): void {
  let scene: Scene | undefined
  const place = (): void => {
    const { beat, slide } = stop()
    const { slides }      = TALK
    const now             = slides[slide]!.slide
    if (scene?.slide !== now) {
      scene?.dispose()
      const folio = slide > 0 && slide < slides.length - 1 ? slide + 1 : null
      scene       = new Scene(host.value!, now, { folio })
      scene.go(beat, true)
      return
    }
    scene.go(beat, instant())
  }
  onMounted(() => {
    if (!declared) define(document.body)
    declared = true
    host.value!.classList.add('tk-frame', 'tk-stage')
    host.value!.style.setProperty('--tk-zoom', String(ZOOM))
    place()
    watch(() => `${stop().slide}.${stop().beat}`, place)
  })
  onBeforeUnmount(() => { scene?.dispose() })
}
