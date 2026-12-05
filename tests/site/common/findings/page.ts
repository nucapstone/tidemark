import { DOMWrapper, mount } from '@vue/test-utils'
import { nextTick }          from 'vue'

import { figure }               from '../../../../docs/.vitepress/lib/shared/common/lengths.ts'
import * as found               from '../../../../docs/.vitepress/lib/shared/findings/traces.ts'
import { declared }             from '../../../../docs/.vitepress/lib/shared/identity/declared.ts'
import { PageFilter }           from '../../../../docs/.vitepress/theme/components/findings/filter.tsx'
import { home }                 from '../../../../docs/.vitepress/theme/components/findings/page.ts'
import { test as base, facing } from '../harness/mounting.ts'

/**
 * Reads the card a figure's mark opens, the words of its band, one run a
 * part, over its tag, each row's name beside its figure, unit, and spread,
 * and the sentence it closes on, or nothing where no card is up.
 */
export function cardRead(): { closing: string, rows: [string, string][], tag: string, title: string } | null {
  const panel = document.querySelector('[role=tooltip]')
  const band  = panel?.querySelector('.tm-card-band')
  const runs  = band && [band, ...band.querySelectorAll('*')].filter(part => part.children.length === 0)
  const cells = panel ? [...panel.querySelectorAll('dd')].map(cell => cell.textContent) : []
  return panel && {
    closing : panel.querySelector('p')!.textContent,
    tag     : panel.querySelector('.tm-card-band .uppercase')!.textContent,
    title   : runs!.map(part => part.textContent).join(' '),
    rows    : [...panel.querySelectorAll('dt')].map((term, at) => [
      term.textContent,
      cells.slice(3 * at, 3 * at + 3).filter(Boolean).join(' ')
    ])
  }
}

/**
 * Reads the hue the open card sets on `property`, the hue its band takes
 * unless another is named.
 */
export const hueRead = (property = '--tm-card-hue'): string =>
  document.querySelector<HTMLElement>('[role=tooltip]')!.style.getPropertyValue(property)

/**
 * Reads the hue a mark's fill class `fill` paints in, as the open card's
 * custom properties name it.
 */
export const filledHue = (fill: string): string => declared(fill.replace('fill-', ''))

/**
 * Writes the sentence a card closes on for SWOT's distance `lead` from the
 * gauge and the offset `against` it reads against, named `name`, taking the
 * gap between the two from their figures as the card's list shows them.
 */
export function closingLine(against: number, lead: number, name: string): string {
  const [shown, offset] = [lead, against].map(value => Number(figure(value).replace('−', '-')))
  const [here, past]    = [lead, shown! - offset!].map(value =>
    `${found.centimeters(Math.abs(value))} ${value >= 0 ? 'above' : 'below'}`)
  return `SWOT reads ${here} the gauge here, ${past} the ${name}.`
}

/**
 * Writes a length in centimeters with its sign.
 */
export const signed = (value: number): string => found.centimeters(value, { signed: true })

/**
 * The page's own test, every figure of the offsets page opening on the gauge
 * and the pass the page opens on, since the page holds them once for every
 * figure it draws, with the page's faces loaded, which the filter in each
 * figure's head sizes its words by.
 */
export const test = base.extend<{ opened: void }>({
  opened: [async ({ page: _page }, use) => {
    home()
    void facing()
    await use()
  }, { auto: true }]
})

/**
 * Mounts the page's filter on the page with its faces loaded, so focus can
 * land in it.
 *
 * Returns:
 *   The page's body, which holds the filter's head and the card it sets on
 *   the page.
 */
export async function mounted(): Promise<DOMWrapper<HTMLElement>> {
  void facing()
  mount(PageFilter, { attachTo: document.body })
  await nextTick()
  return new DOMWrapper(document.body)
}
