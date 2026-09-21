import type { SectionSlug } from './registries.ts'

/** Where one page of a section sits, as a link from anywhere on the site. */
export const pageRoute = (section: SectionSlug, page: string): string =>
  `${sectionRoute(section)}${page}`

/** The same page as VitePress names it, relative to the folder the pages sit in. */
export const sectionPage = (section: SectionSlug, page: string): string =>
  `${section}/${page}.md`

export function sectionRoute(section: SectionSlug): string {
  return `/${section}/`
}
