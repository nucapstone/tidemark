import { useData } from 'vitepress'
import { type Component, type PropType, type VNode, defineComponent, h, ref } from 'vue'

import { CLONE }                        from '../../../lib/shared/data/clone.ts'
import { useUnpack }                    from '../../../lib/shared/data/unpack.ts'
import { type Cloned, WALKTHROUGH_KEY } from '../../../lib/shared/site/content-schemas.ts'
import { Strip }                        from '../../shared/strip.tsx'
import { Who }                          from './parts.tsx'
import { Shrunk }                       from './previews.tsx'

/**
 * The replay's seed: release `tag`'s tars unpacking under its name, grouped by
 * the place on the clone each fills, over the Data overview's clone `shelf`
 * draws, whose places fill as their tars light, in the order that figure
 * fills them. Every place shows filled while the site's drawings hold and
 * before script runs.
 */
export const Seeded = defineComponent({
  name: 'ReproduceSeeded',

  props: {
    shelf : { required: true, type: Object as PropType<Component> },
    tag   : { required: true, type: String }
  },

  setup(props) {
    const { frontmatter }             = useData()
    const cloned                      = frontmatter.value[WALKTHROUGH_KEY] as Cloned
    const root                        = ref<HTMLElement>()
    const { beat, shares, unpacking } = useUnpack(root, cloned.tars)
    return (): VNode => (
      <span class='grid gap-10' ref={root}>
        <Strip
          beat={beat.value}
          name={<Who side='release'>{`Release ${props.tag}`}</Who>}
          unpacking={unpacking}
        />
        <Shrunk class='seed-shelf' tall={0.78}>
          {h(
            props.shelf,
            { blocks: cloned.blocks, shares: shares.value, stamped: CLONE.unpacked },
            { default: () => [] }
          )}
        </Shrunk>
      </span>
    )
  }
})
