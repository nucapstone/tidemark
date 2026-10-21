import fs from 'node:fs'

import { type BrowserContext, type Locator, type Page, expect, test } from '@playwright/test'

import * as computed                     from './computed.ts'
import { BASE, HEAD, type Site, WIDTHS } from './sites.ts'

/**
 * One build's page open in a tab of its own, beside every element it reads.
 */
class Shown {
  readonly page  : Page
  readonly reads : computed.Read[]

  constructor(page: Page, reads: computed.Read[]) {
    this.page  = page
    this.reads = reads
  }

  /**
   * Opens `address` as `site` builds it and reads every element. The tab asks
   * the working tree's preview for every address and takes each answer from
   * `site`'s, so a page that prints where it is served prints the same place
   * for either build.
   */
  static async open(context: BrowserContext, site: Site, address: string): Promise<Shown> {
    const opening = await context.newPage()
    await opening.route(`${HEAD.origin}/**`, async route => {
      const url = route.request().url().replace(HEAD.origin, site.origin)
      await route.fulfill({ response: await route.fetch({ url }) })
    })
    await computed.opened(opening, HEAD.address(address))
    return new Shown(opening, await computed.readsOf(opening))
  }

  /**
   * Every element the reading holds, as its place beside its markup.
   */
  get outline(): string[] {
    return this.reads.map(read => `${read.place} ${read.shape}`)
  }

  /**
   * Reads every element again once the page's network goes quiet, since a
   * component the page loads late may have mounted since the first reading.
   */
  async again(): Promise<Shown> {
    await this.page.waitForLoadState('networkidle')
    await computed.settled(this.page)
    return new Shown(this.page, await computed.readsOf(this.page))
  }

  /**
   * The first element whose place or markup differs from `base`'s reading, or
   * nothing where the two carry the same markup.
   */
  partingFrom(base: Shown): string | undefined {
    const [then, now] = [base.outline, this.outline] as const
    const index       = Array.from({ length: Math.max(then.length, now.length) }, (_, at) => at)
      .find(at => then[at] !== now[at])
    return index === undefined ? undefined : `${then[index] ?? 'nothing'} → ${now[index] ?? 'nothing'}`
  }

  /**
   * The place the widget `MIGRATED` names for `address` stands in, or nothing
   * where the page carries none.
   */
  async placeOf(address: string): Promise<string | null> {
    const selector = MIGRATED[address]
    return selector === undefined ? null : await computed.placeOf(this.page, selector)
  }
}

const BASE_PAGES = new Set(BASE.pages)
/**
 * Each widget the change moves onto utilities, under the page carrying it, by
 * the selector finding it in the base's build. A utility composes some of the
 * properties a rule wrote out whole, so the widget is held to the pixels it
 * draws rather than to its computed styles.
 */
const MIGRATED: Readonly<Record<string, string>> = { 'identity/': '.tm-faces' }
/**
 * What a reader does to a migrated widget before the two builds' pixels are
 * compared, under the state it leaves the widget in.
 */
const STATES: Readonly<Record<string, (widget: Locator) => Promise<void>>> = {
  'at rest': async () => {},

  'with its first option picked and pointed at': async widget => {
    await widget.getByRole('radio').first().click()
  }
}

/**
 * Whether `place` stands outside the element at `migrated`, as every place does
 * on a page that migrates no widget.
 */
const outside = (place: string, migrated: string | null): boolean =>
  migrated === null || place !== migrated && !place.startsWith(`${migrated}>`)

/**
 * Opens `address` as each build lays it out and reads both, reading each once
 * more where the two carry other markup.
 */
async function shownBoth(context: BrowserContext, address: string): Promise<[Shown, Shown]> {
  const shown = await Promise.all([Shown.open(context, BASE, address), Shown.open(context, HEAD, address)])
  return shown[1].partingFrom(shown[0]) === undefined
    ? shown
    : await Promise.all([shown[0].again(), shown[1].again()])
}

for (const page of HEAD.pages) {
  test(`/${page} computes what the base computes`, async ({ context }) => {
    test.skip(!BASE_PAGES.has(page), 'The base builds no such page')
    const [before, after] = await shownBoth(context, page)
    const parted          = after.partingFrom(before)
    test.skip(parted !== undefined, `The page carries other markup than the base, first at ${parted}`)
    const migrated        = await before.placeOf(page)
    const places          = after.reads
      .filter((read, index) => read.hash !== before.reads[index]!.hash)
      .map(read => read.place)
      .filter(place => outside(place, migrated))
      .slice(0, 20)
    const [then, now]     = await Promise.all([before, after].map(one => computed.stylesAt(one.page, places)))
    const changed         = Object.fromEntries(places
      .map(place => [place, Object.fromEntries(Object.entries(now![place]!)
        .filter(([name, value]) => then![place]![name] !== value)
        .map(([name, value]) => [name, `${then![place]![name]} → ${value}`]))] as const)
      .filter(([, parts]) => Object.keys(parts).length > 0))
    expect(changed).toStrictEqual({})
  })
}

for (const page of Object.keys(MIGRATED)) {
  for (const [state, act] of Object.entries(STATES)) {
    test(`/${page} draws its migrated widget ${state} as the base draws it`, async ({ context }) => {
      const shown    = await shownBoth(context, page)
      const migrated = await shown[0].placeOf(page)
      test.skip(migrated === null, 'The base carries no such widget')
      const [was, is] = await Promise.all(shown.map(async ({ page: opened }) => {
        const widget = opened.locator(computed.selectorOf(migrated!))
        await act(widget)
        await computed.settled(opened)
        return { box: await widget.boundingBox(), png: await widget.screenshot() }
      }))
      expect(is!.box).toStrictEqual(was!.box)
      expect(is!.png.equals(was!.png)).toBe(true)
    })
  }
}

test.describe('the committed drawings', () => {
  test.skip(({ viewport }) => viewport?.width !== WIDTHS.at(-1), 'A drawing draws at its own size at every width')

  for (const drawing of HEAD.drawings) {
    test(`${drawing} draws what the base draws`, async ({ context }) => {
      const committed = (site: Site): string => fs.readFileSync(site.file(drawing), 'utf8')
      test.skip(!BASE.drawings.includes(drawing), 'The base commits no such drawing')
      test.skip(committed(BASE) === committed(HEAD), 'The file is the base’s byte for byte')
      const shot            = async (site: Site): Promise<Buffer> => {
        const opening = await context.newPage()
        const encoded = Buffer.from(committed(site)).toString('base64')
        await opening.setContent(`<img alt="" src="data:image/svg+xml;base64,${encoded}">`)
        await opening.locator('img').evaluate(async (image: HTMLImageElement) => { await image.decode() })
        return await opening.locator('img').screenshot()
      }
      const [before, after] = await Promise.all([shot(BASE), shot(HEAD)])
      expect(after.equals(before)).toBe(true)
    })
  }
})
