import { useData }                              from 'vitepress'
import { type VNode, computed, defineComponent } from 'vue'

import { Calling }                     from './calling.ts'
import * as parties                    from './parties.ts'
import { PARTS, STAGE, badged, sides } from './parts.tsx'
import { badge }                       from '../../../../lib/shared/front/team/badge.ts'
import { reverse }                     from '../../../../lib/shared/front/team/disk.ts'
import { FRONT_KEY, type Front }       from '../../../../lib/shared/site/content-schemas.ts'

/**
 * The team section, the badge at its middle naming every party in two columns
 * either side of a plumb line, each column bringing its side's coins out from
 * behind the badge, a held teammate's coin turning over to the marks of their
 * profiles, and the badge's rim reading out the party held. The section's own
 * words say the same, so the page keeps them hidden, where GitHub and the
 * site's search still read them. The authors come from the citation as
 * `docs:render` writes it, and the address and each mark's glyph from the
 * repository through the page's frontmatter.
 */
export const Team = defineComponent({
  name: 'Team',

  setup(_, { slots }) {
    const { frontmatter } = useData()
    const calling         = new Calling(STAGE)
    const front           = computed(() => frontmatter.value[FRONT_KEY] as Front)
    const stamped         = computed(() =>
      badge({ address: front.value.address, affiliation: parties.AFFILIATION, parties: parties.PARTIES }))
    const backs           = computed(() => parties.TEAMMATES.map((teammate, at) =>
      reverse(teammate, front.value.glyphs, `tm-coin-back-${at}`)))

    return (): VNode => (
      <div class={PARTS.team()} style={STAGE.boxed} {...calling.rooted}>
        {sides(backs.value, calling)}
        {badged(calling, stamped.value)}
        <div hidden>{slots.default?.()}</div>
      </div>
    )
  }
})
