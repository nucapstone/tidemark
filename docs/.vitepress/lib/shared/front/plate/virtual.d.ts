/**
 * The loader of each section's plate, under the section's slug, which the
 * configuration serves as a module of its own.
 */
declare module 'virtual:tidemark-plates' {
  const loaders: Readonly<Record<
    import('../../site/registries.ts').SectionSlug,
    () => Promise<{ default: import('./schemas.ts').SectionPlate }>
  >>
  export default loaders
}
