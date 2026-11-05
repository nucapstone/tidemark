/**
 * What the configuration adds to the frontmatter of each page holding a visual
 * the sandbox lists, under the file that page is built from, as
 * `placedModule` in `lib/config/sandbox.ts` serves it.
 */
declare module 'virtual:tidemark-placed.json' {
  const placed: Readonly<Record<string, Readonly<Record<string, unknown>>>>
  export default placed
}
