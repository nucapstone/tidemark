import { useData }                        from 'vitepress'
import { type VNode, defineComponent, h } from 'vue'

import authors from '../../../../lib/rendered/authors.json' with { type: 'json' }
import { FRONT_KEY, type Front }                    from '../../../../lib/shared/site/content-schemas.ts'
import { OFFSITE }                                  from '../../../../lib/shared/site/constants.ts'
import { benchmarkDisk, type Partner, partnerDisk } from '../../../../lib/shared/front/team/disk.ts'

const AFFILIATION = ['Roux Institute', 'Northeastern University'] as const

/**
 * Each partner the team works with, beside the address its disk links to,
 * which the section's words link the partner by as well.
 */
export const PARTNERS: readonly (Partner & { href: string })[] = [
  {
    href  : 'https://www.khoury.northeastern.edu/people/philip-bogden/',
    label : 'Advised by Professor Bogden at Northeastern University’s Roux Institute',
    name  : ['Professor', 'Bogden'],
    place : 'Roux Institute',
    role  : 'Advisor'
  },
  {
    href  : 'https://gmri.org/',
    label : 'The Gulf of Maine Research Institute, which runs the low-cost gauge network with NERACOOS',
    name  : ['GMRI'],
    place : 'With NERACOOS',
    role  : 'Gauge network'
  },
  {
    href  : 'https://www.researchgate.net/profile/Hannah-Baranes',
    label : 'Dr. Baranes, the project’s stakeholder, of the Coastal Dynamics Lab at GMRI, which holds the '
          + 'surveyed sensor elevations and shares them',
    name  : ['Dr.', 'Baranes'],
    place : 'Coastal Dynamics Lab',
    role  : 'Stakeholder'
  }
]

const partnered = (partner: (typeof PARTNERS)[number], at: number): VNode => h('li', {}, [
  h('a', {
    class     : 'tm-team-partner',
    href      : partner.href,
    innerHTML : partnerDisk(partner, `tm-partner-${at}`),
    ...OFFSITE
  })
])

/**
 * The team, stamped on a survey benchmark disk beside a smaller disk for each
 * partner, which stamps who advises the work and whose network and surveys it
 * rests on. The section's own words say the same, so the page keeps them
 * hidden, where GitHub and the site's search still read them. The authors come
 * from the citation as `docs:render` writes it, and the address from the
 * repository through the page's frontmatter.
 */
export const Team = defineComponent({
  name: 'Team',

  setup(_, { slots }) {
    const { frontmatter } = useData()
    return (): VNode => {
      const { address } = frontmatter.value[FRONT_KEY] as Front
      return h('div', { class: 'tm-team' }, [
        h('div', {
          class     : 'tm-team-disk',
          innerHTML : benchmarkDisk({ address, affiliation: AFFILIATION, authors })
        }),
        h('ul', { class: 'tm-team-partners' }, PARTNERS.map(partnered)),
        h('div', { class: 'tm-team-words', hidden: true }, slots.default?.())
      ])
    }
  }
})
