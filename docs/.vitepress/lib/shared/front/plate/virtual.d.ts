/**
 * The loader of each section's plate, under the section's slug, which the
 * configuration serves as a module of its own.
 */
declare module 'virtual:tidemark-plates' {
  const loaders: Readonly<Record<string, () => Promise<{ default: unknown }>>>
  export default loaders
}
