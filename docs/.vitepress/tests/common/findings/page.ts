import * as found       from '../../../lib/shared/findings/traces.ts'
import { home }         from '../../../theme/components/findings/page.ts'
import { test as base } from '../harness/mounting.ts'

/**
 * Reads the card a figure's mark opens, its title over each row's name
 * beside its value, or nothing where no card is up.
 */
export function cardRead(): { rows: [string, string][], title: string } | null {
  const panel = document.querySelector('[role=tooltip]')
  return panel && {
    title : panel.querySelector('.tm-card-band')!.textContent,
    rows  : [...panel.querySelectorAll('li')].map(row => {
      const [, name, value] = [...row.children].map(cell => cell.textContent)
      return [name!, value!]
    })
  }
}

/**
 * Reads the classes of the spot each row of the open card opens on.
 */
export const spotsRead = (): string[] => [...document.querySelectorAll('[role=tooltip] li > span:first-child')]
  .map(spot => spot.getAttribute('class')!)

/**
 * Writes a length in centimeters with its sign.
 */
export const signed = (value: number): string => found.centimeters(value, { signed: true })

/**
 * The page's own test, every figure of the offsets page opening on the gauge
 * and the pass the page opens on, since the page holds them once for every
 * figure it draws.
 */
export const test = base.extend<{ opened: void }>({
  opened: [async ({ page: _page }, use) => {
    home()
    await use()
  }, { auto: true }]
})
