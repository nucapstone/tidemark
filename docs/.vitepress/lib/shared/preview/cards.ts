import { createHash } from 'node:crypto'
import fs             from 'node:fs'
import path           from 'node:path'

import { get, ls, put, rm, verify } from 'cacache'

import manifest     from '../../../../package.json' with { type: 'json' }
import { cacheDir } from '../site/paths.ts'
import { Kit }      from './kit.ts'
import * as preview from './preview.ts'

/**
 * Each renderer's version as the site's manifest pins it, which every card's
 * key in the cache carries, so a renderer moved to a new release draws every
 * card again.
 */
const RENDERERS = (['satori', '@resvg/resvg-js'] as const)
  .map(name => `${name}@${manifest.devDependencies[name]}`)
  .join(' ')
/**
 * The touch icon's path under the built site.
 */
export const TOUCH_ICON = 'apple-touch-icon.png'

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
   * Draws `card` as a PNG beside the stylesheet `built`, taking it from the
   * cache wherever one drawn from the same SVG by the same renderers is held
   * there and keeping it there otherwise.
   *
   * Returns:
   *   The PNG beside the key the cache holds it under.
   */
  async drawn(card: Card, built: string): Promise<{ key: string, png: Buffer }> {
    const svg  = await card.drawn(this.kit, built)
    const key  = createHash('sha256').update(svg).update(this.#renderers).digest('hex')
    const held = await get.info(this.#cache, key)
    const png  = held ? (await get(this.#cache, key)).data : await preview.rasterized(svg)
    if (!held) await put(this.#cache, key, png)
    return { key, png }
  }

  /**
   * Whether `card` stands in the built site under `outDir`.
   */
  wrote(outDir: string, card: string): boolean {
    return fs.existsSync(path.join(outDir, card))
  }

  /**
   * Writes each card into `outDir` under the path it is named by, beside the
   * touch icon, taking each one from the cache wherever one drawn from the
   * same SVG by the same renderers is held there and drawing the rest, then
   * drops from the cache every card the build did not write. Each card is
   * drawn beside every stylesheet the build wrote under `outDir`.
   *
   * Args:
   *   outDir : The folder the site is built into.
   *   cards  : Each card the pages named, under its path in the built site.
   */
  async write(outDir: string, cards: ReadonlyMap<string, Card>): Promise<void> {
    const built = fs.globSync('assets/**/*.css', { cwd: outDir }).toSorted()
      .map(sheet => fs.readFileSync(path.join(outDir, sheet), 'utf8'))
      .join('\n')
    const kept  = new Set(await Promise.all([...cards].map(async ([card, shown]) => {
      const { key, png } = await this.drawn(shown, built)
      const file         = path.join(outDir, card)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, png)
      return key
    })))
    fs.writeFileSync(path.join(outDir, TOUCH_ICON), await preview.touchIcon(this.kit))

    const stale = Object.keys(await ls(this.#cache)).filter(key => !kept.has(key))
    await Promise.all(stale.map(key => rm(this.#cache, key)))
    if (stale.length > 0) await verify(this.#cache)
  }
}
