import type { SectionSlug } from './registries.ts'

export function sectionRoute(section: SectionSlug): string {
  return `/${section}/`
}
