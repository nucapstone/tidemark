import { type VueWrapper, mount } from '@vue/test-utils'

import { StationCatalog } from '../../../../docs/.vitepress/theme/components/catalog/catalog.tsx'

/**
 * The two sensors on one pier at Machias, which one pin and two dots stand for.
 */
export const MACHIAS = ['Hohonu_tide_Machias_radar', 'Hohonu_tide_Machias_ultrasonic']

/**
 * The chip of the column `name` on the Station Catalog's ledger.
 */
export const chipOf = (figure: VueWrapper, name: string) => figure.get(`[data-column="${name}"]`)

/**
 * The dot the card's row beneath the chart sets for `station`.
 */
export const dotOf = (figure: VueWrapper, station: string) => figure.get(`[data-gauge="${station}"]`)

/**
 * The Station Catalog's figure on the page itself, so the keyboard's focus
 * moves through it.
 */
export const placed = (): VueWrapper => mount(StationCatalog, { attachTo: document.body })
