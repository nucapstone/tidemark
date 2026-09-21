// Reading order rather than alphabetical, because the list order is the navigation bar's.
export const SECTIONS = [
  { label: 'Background',   slug: 'background'   },
  { label: 'Sources',      slug: 'sources'      },
  { label: 'Related Work', slug: 'related-work' },
  { label: 'Methods',      slug: 'methods'      },
  { label: 'Reference',    slug: 'reference'    },
  { label: 'Reproduce',    slug: 'reproduce'    }
] as const

export type Section     = (typeof SECTIONS)[number]
export type SectionSlug = Section['slug']
