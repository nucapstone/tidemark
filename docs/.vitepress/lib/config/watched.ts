import type { Plugin } from 'vite'

/**
 * Each `:has()` in `css` that reads a pointer or the focus, as written there.
 */
export function watched(css: string): string[] {
  const bare = css.replaceAll(/\\./gu, '__')
  return [...bare.matchAll(/:has\(/gu)].flatMap(({ 0: opening, index }) => {
    let end = index + opening.length
    for (let depth = 1; depth && end < bare.length; end++) {
      depth += bare[end] === '(' ? 1 : bare[end] === ')' ? -1 : 0
    }
    return /:(?:hover|focus)/u.test(bare.slice(index, end)) ? [css.slice(index, end)] : []
  })
}

/**
 * Fails the build where a sheet it writes holds `:hover` or `:focus` inside
 * `:has()`, since a browser then restyles far more of a page than changed each
 * time the page redraws.
 */
export function unwatched(): Plugin {
  return {
    enforce: 'post',
    name: 'tidemark-unwatched',

    generateBundle(_options, bundle) {
      const found = Object.values(bundle).flatMap(file =>
        file.type === 'asset' && file.fileName.endsWith('.css')
          ? watched(String(file.source)).map(selector => `${file.fileName}: ${selector}`)
          : []
      )
      if (found.length === 0) return
      this.error(
        'Style the holder with :hover, or with [data-keyed] for the keyboard’s focus, in place of:\n' + found.join('\n')
      )
    }
  }
}
