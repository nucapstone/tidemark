import { createHash }        from 'node:crypto'
import fs                    from 'node:fs'
import path                  from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { get, index, ls, put, rm } from 'cacache'

import manifest                                  from '../../../../../package.json' with { type: 'json' }
import { cacheDir }                              from '../site/paths.ts'
import { Kit }                                   from './kit.ts'
import * as preview                              from './preview.ts'
import { RENDITIONS, type Rendition, renditionAt } from './renditions.ts'

/**
 * Each renderer's and encoder's version as the site's manifest pins it, which
 * every card's key in the cache carries, so a renderer moved to a new release
 * draws every card again.
 */
const RENDERERS = (['satori', '@resvg/resvg-js', 'sharp'] as const)
  .map(name => `${name}@${manifest.devDependencies[name]}`)
  .join(' ')
/**
 * What the key of the entry recording a build's cards opens on, ahead of the
 * folder that build writes the site into.
 */
const BUILT = 'built '
/**
 * The touch icon's path under the built site.
 */
export const TOUCH_ICON = 'apple-touch-icon.png'

/**
 * Rasterizes a card's SVG at the width `rendition` names and encodes it as
 * the rendition's type.
 */
async function encoded(svg: string, { type, width }: Rendition): Promise<Buffer> {
  const png = await preview.rasterized(svg, { fitTo: { mode: 'width', value: width } })
  return type === 'image/webp' ? preview.webp(png) : png
}

/**
 * One card a page names, which says what it shows for a reader who cannot see
 * it and draws itself as an SVG from the kit and the stylesheet the site's
 * build writes.
 */
export interface Card {
  described(kit: Kit): string
  drawn(kit: Kit, built: string): Promise<string>
}

/**
 * The cards a build writes into the built site, drawn from one kit, each kept
 * in a cache between builds under the SVG it is drawn from and the renderers
 * that drew it.
 */
export class Cards {
  readonly kit        : Kit
  readonly #cache     : string
  readonly #renderers : string

  constructor(cache: string, kit: Kit, renderers = RENDERERS) {
    this.#cache     = cache
    this.kit        = kit
    this.#renderers = renderers
  }

  /**
   * The cards drawn from the kit the repository holds, kept under
   * `.cache/previews`.
   *
   * Args:
   *   metaUrl: Where the caller sits, from which the repository is found.
   */
  static under(metaUrl: string): Cards {
    return new Cards(cacheDir(metaUrl, 'previews'), Kit.read(metaUrl))
  }

  /**
   * Draws `card` in the form `rendition` names beside the stylesheet `built`,
   * rasterizing its SVG at the rendition's width and encoding it as the
   * rendition's type, taking it from the cache wherever one drawn from the
   * same SVG in the same form by the same renderers is held there and keeping
   * it there otherwise.
   *
   * Returns:
   *   The image beside the key the cache holds it under.
   */
  async drawn(card: Card, built: string, rendition: Rendition = RENDITIONS.card): Promise<{ image: Buffer, key: string }> {
    const svg   = await card.drawn(this.kit, built)
    const key   = createHash('sha256').update(svg).update(this.#renderers).update(JSON.stringify(rendition)).digest('hex')
    // An entry whose content another build removed throws ENOENT, as a missing entry does (cacache 21.0.1 `get.js`, `content/read.js`).
    const held  = await get(this.#cache, key).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
    })
    const image = held?.data ?? await encoded(svg, rendition)
    if (!held) await put(this.#cache, key, image)
    return { image, key }
  }

  /**
   * Whether `card` stands in the built site under `outDir`.
   */
  wrote(outDir: string, card: string): boolean {
    return fs.existsSync(path.join(outDir, card))
  }

  /**
   * Writes each card into `outDir` under the path it is named by, in the form
   * its extension names, beside the touch icon, taking each one from the cache
   * wherever one drawn from the same SVG in the same form by the same renderers
   * is held there and drawing the rest. Each card is drawn beside every
   * stylesheet the build wrote under `outDir`. The cache then records the
   * cards this build wrote under `outDir` and drops every card that no build
   * sharing the cache wrote, a build counting only while the folder it wrote
   * into stands.
   *
   * Args:
   *   outDir : The folder the site is built into.
   *   cards  : Each card the pages named, under its path in the built site.
   */
  async write(outDir: string, cards: ReadonlyMap<string, Card>): Promise<void> {
    const built = fs.globSync('assets/**/*.css', { cwd: outDir }).toSorted()
      .map(sheet => fs.readFileSync(path.join(outDir, sheet), 'utf8'))
      .join('\n')
    const kept  = await Promise.all([...cards].map(async ([card, shown]) => {
      const { image, key } = await this.drawn(shown, built, renditionAt(card))
      const file           = path.join(outDir, card)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, image)
      return key
    }))
    fs.writeFileSync(path.join(outDir, TOUCH_ICON), await preview.touchIcon(this.kit))
    const record = `${BUILT}${path.resolve(outDir)}`
    if (!isDeepStrictEqual((await get.info(this.#cache, record))?.metadata, kept)) {
      await put(this.#cache, record, '', { metadata: kept })
      await index.compact(this.#cache, record, (newer, older) => newer.key === older.key)
    }

    const entries = Object.values(await ls(this.#cache))
    const builds  = entries
      .filter(({ key }) => key.startsWith(BUILT) && fs.existsSync(key.slice(BUILT.length)))
    const live    = new Set([...builds.map(({ key }) => key), ...builds.flatMap(({ metadata }) => metadata)])

    const { held = [], stale = [] } = Object.groupBy(entries, ({ key }) => live.has(key) ? 'held' : 'stale')
    await Promise.all(stale.map(({ key }) => rm(this.#cache, key)))
    // `rm.content` resolves false on content another build removed first (cacache 21.0.1 `content/rm.js`).
    const orphans = new Set(stale.map(({ integrity }) => integrity))
      .difference(new Set(held.map(({ integrity }) => integrity)))
    await Promise.all([...orphans].map(integrity => rm.content(this.#cache, integrity)))
  }
}
