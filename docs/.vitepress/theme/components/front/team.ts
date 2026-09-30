import { useData }                        from 'vitepress'
import { type VNode, defineComponent, h } from 'vue'

import { FRONT_KEY, type Front } from '../../../lib/shared/site/content-schemas.ts'
import { benchmarkDisk }         from '../../../lib/shared/front/disk.ts'

const AFFILIATION = ['Roux Institute', 'Northeastern University'] as const

/**
 * The team, stamped on a survey benchmark disk in a bubble beside another
 * holding the section's own words, which say who advises the work and whose
 * network and surveys it rests on.
 * The authors and the address come from the repository through the page's
 * frontmatter.
 */
export const Team = defineComponent({
  name: 'Team',

  setup(_, { slots }) {
    const { frontmatter } = useData()
    return (): VNode => {
      const { address, authors } = frontmatter.value[FRONT_KEY] as Front
      return h('div', { class: 'tm-team' }, [
        h('div', {
          class     : 'tm-bubble tm-team-disk',
          innerHTML : benchmarkDisk({ address, affiliation: AFFILIATION, authors })
        }),
        h('div', { class: 'tm-bubble tm-team-words' }, slots.default?.())
      ])
    }
  }
})
