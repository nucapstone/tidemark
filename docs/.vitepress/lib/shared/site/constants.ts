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
export const SITE_TITLE = 'Tidemark'
/**
 * The name a drawing's stamp is registered under, which the renderer sets
 * after each drawing a page embeds.
 */
export const STAMP      = 'TidemarkStamp'
/**
 * The line the front page's hero sets under the wordmark, which the identity
 * page's widgets set again beneath the title and in each face.
 */
export const TAGLINE    = 'Satellite altimetry against Maine’s tide gauges.'
