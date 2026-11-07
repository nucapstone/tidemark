import type { Plugin } from 'vite'

/**
 * Serves each of `modules` under its id as a module no file stands behind, so
 * it joins the build as a file would. The id each one resolves to opens on a
 * null byte, the convention Vite's plugins keep for such a module, and a query
 * after it, such as the one the dev server reads a stylesheet as itself by,
 * loads the same module.
 *
 * Args:
 *   modules : What each module holds, under the id it is imported by.
 *   name    : The plugin's name, as Vite reports it.
 */
export function virtualModules<Held extends Promise<string> | string>(
  modules : Readonly<Record<string, () => Held>>,
  name    : string
) {
  return {
    load      : (id: string) => id.startsWith('\0') ? modules[id.slice(1).split('?', 1)[0]!]?.() : undefined,
    name      : name,
    resolveId : (id: string) => id in modules ? `\0${id}` : undefined
  } satisfies Plugin
}
