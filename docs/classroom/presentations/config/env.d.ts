/**
 * The facts the talks' build defines from the package's manifest, which a
 * slide reads as `import.meta.env`.
 */
interface ImportMetaEnv {
  readonly TIDEMARK_HOST       : string
  readonly TIDEMARK_REPOSITORY : string
}
