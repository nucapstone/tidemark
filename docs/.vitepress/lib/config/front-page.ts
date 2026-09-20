import type { PageData } from 'vitepress'

import type { SectionSlug } from '../shared/registries.ts'
import { sectionRoute }     from '../shared/routes.ts'

const FRONT_PAGE = 'index.md'

const pageRoute = (section: SectionSlug, page: string): string => `${sectionRoute(section)}${page}`

export function frontPage(): PageData['frontmatter'] {
  return {
    layout: 'home',

    hero: {
      name    : 'Tidemark',
      tagline : 'Satellite altimetry against Maine\u2019s tide gauges.',
      text    : 'Can a satellite stand in for the survey a tide gauge waits on?',

      actions: [
        { link: pageRoute('background', 'network'), text: 'Read the Background', theme: 'brand' },
        { link: pageRoute('reproduce', 'clone'),    text: 'Reproduce the Work',  theme: 'alt'   }
      ]
    },

    features: [
      {
        details  : 'A low-cost gauge measures the distance from its sensor down to the water, which says nothing about flooding until a crew has surveyed how high that sensor sits.',
        link     : pageRoute('background', 'network'),
        linkText : 'The survey behind every gauge',
        title    : 'A Gauge Waits on a Survey'
      },
      {
        details  : 'SWOT measures sea level near the coast from orbit, so each pass over a gauge is a second reading of the same water surface.',
        link     : pageRoute('sources', 'stations'),
        linkText : 'Where the data comes from',
        title    : 'A Satellite Passes Overhead'
      },
      {
        details  : 'Tidemark compares the two readings across Maine\u2019s gauge network to find out whether enough passes can set a sensor\u2019s elevation as well as a survey does.',
        link     : pageRoute('related-work', 'errors'),
        linkText : 'Where the comparison can go wrong',
        title    : 'Enough Passes Could Replace the Visit'
      }
    ]
  }
}

export function withFrontPage(
  page: Pick<PageData, 'frontmatter' | 'relativePath'>
): Partial<PageData> | undefined {
  return page.relativePath === FRONT_PAGE
    ? { frontmatter: { ...page.frontmatter, ...frontPage() } }
    : undefined
}
