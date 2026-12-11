import { everyValue } from '@tidemark/kit/chrome'
import { useMotion }  from '@tidemark/kit/motion'
import { useMounted } from '@vueuse/core'
import { useData }    from 'vitepress'
import { type VNode, defineComponent, ref } from 'vue'

import { useUnpack }              from '../../../lib/shared/data/unpack.ts'
import { CLONE_KEY, type Cloned } from '../../../lib/shared/site/content-schemas.ts'
import { Strip }                  from '../../shared/strip.tsx'
import { Shelf }                  from './shelf.tsx'

/**
 * The Data overview's figure of a fresh clone filling as the release's tars
 * unpack: the strip of those tars sits at the clone's foot, and each place on
 * the clone fills as its tars light, from empty once a reader first sees the
 * figure. Pressing a tar unpacks it and every tar after it again, so the
 * strip ends with every tar lit, and the strip's own press unpacks them all
 * again. Where the site's drawings are paused the strip takes no press once
 * the figure mounts, since a press then changes nothing, while the server
 * renders every press so the page hydrates as it was rendered. Every place
 * shows filled while the site's drawings hold and before script runs. The
 * overview's table of the data the project keeps, which the figure stands
 * over, stays folded shut beneath it.
 */
export const FreshClone = defineComponent({
  name: 'FreshClone',

  setup(_props, { slots }) {
    const { frontmatter }                   = useData()
    const cloned                            = frontmatter.value[CLONE_KEY] as Cloned
    const root                              = ref<HTMLElement>()
    const { paused }                        = useMotion()
    const mounted                           = useMounted()
    const { beat, play, shares, unpacking } = useUnpack(root, cloned.tars)
    return (): VNode => {
      const held = mounted.value && paused.value
      return (
        <div ref={root}>
          <Shelf blocks={cloned.blocks} shares={shares.value}>
            {{
              default: () => [
                <div class='grid gap-12 px-2 pt-14 pb-2'>
                  <Strip
                    again={held ? null : () => { play(0) }}
                    beat={beat.value}
                    name='Fresh clone'
                    pick={held ? null : index => { play(unpacking.starts[index]!) }}
                    ruled={false}
                    unpacking={unpacking}
                  />
                </div>
              ]
            }}
          </Shelf>
          {everyValue(slots.default)}
        </div>
      )
    }
  }
})
