export const FIGURE     = 'TidemarkFigure'
export const FRONT_PAGE = 'index.md'
/**
 * The default theme's layout the front page takes, under which name the theme
 * registers the site's own front page in place of the default theme's.
 */
export const HOME       = 'home'
/**
 * What a link to a page off the site carries, which opens that page in a new
 * tab and sends it no referrer.
 */
export const OFFSITE    = { rel: 'noreferrer', target: '_blank' } as const
export const PAGES_DIR  = 'pages'
/**
 * The attribute the theme sets on the page's root element once every
 * component the page loads late has rendered, which the accessibility check
 * waits on before reading the page.
 */
export const READY      = 'data-ready'
export const SITE_TITLE = 'Tidemark'
/**
 * The class the configuration sets on the layout of a page opening on a
 * splash through VitePress's `pageClass`, which spans the page's first drawing
 * across the whole window and hides what precedes it.
 */
export const SPLASH     = 'tm-splash'
/**
 * The name a drawing's stamp is registered under, which the renderer sets
 * after each drawing a page embeds.
 */
export const STAMP      = 'TidemarkStamp'
/**
 * The heading of the Reproduce overview's section the walkthrough wraps,
 * which its title card sets on the site in place of the heading.
 */
export const STARTING   = 'Starting from Zero'
/**
 * The line the front page's hero sets under the wordmark, which the identity
 * page's widgets set again beneath the title and in each face.
 */
export const TAGLINE    = 'Satellite altimetry against Maine’s tide gauges.'
