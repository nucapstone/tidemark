import type { SectionSlug } from './registries.ts'

export const pageRoute = (section: SectionSlug, page: string): string =>
  `${sectionRoute(section)}${page}`

export const sectionPage = (section: SectionSlug, page: string): string =>
  `${section}/${page}.md`

export function sectionRoute(section: SectionSlug): string {
  return `/${section}/`
}
