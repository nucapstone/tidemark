import { PLATE_MARK, SLOTS, slotted } from '../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import {
  HIGHLIGHTED,
  classesOf,
  elementsIn,
  figured,
  marked,
  marksIn,
  overfineIn,
  styledIn,
  textOf
} from './harness/markup.ts'
import { declaredIn } from './sheet/declared.ts'
import { flatOpacitiesIn } from './sheet/opacities.ts'
import { Sheet } from './sheet/sheet.ts'

export function undeclared(sheet: Sheet, bundled: boolean) {
  const rules = bundled ? sheet.outside('legacy').outside('properties') : sheet
  return {
    literals: rules.literals,
    scheme: [...sheet.schemed].filter(name => name === 'tr' || name.startsWith('tr-'))
  }
}

export function missingSlots(sheets: Sheet[]) {
  const dark = Object.assign({}, ...sheets.map(sheet => sheet.declaredFor('dark', 'tr')))
  return SLOTS.map(slotted).filter(token => !Object.hasOwn(dark, token))
}

export function unpainted(markup: string, painted: Set<string>) {
  return [...marksIn(markup)].filter(name => name.startsWith('tr-') && !painted.has(name))
}

export function pageParts(page: string) {
  const elements = elementsIn(page)
  const drawings = marked(elements, PLATE_MARK)
  return {
    blocks: elements.filter(({ node }) => node.tag === 'style').map(({ node }) => textOf(node)),
    drawings: drawings.map(({ node }) => node.loc.source),
    inProse: drawings.some(({ above }) => above.some(node => classesOf(node).includes('vp-doc'))),
    images: elements.filter(figured).map(({ node }) => node.loc.source)
  }
}

export function inlineStyles(page: string) {
  return {
    lengths: styledIn(page)
      .flatMap(declaredIn)
      .filter(item => !item.worked)
      .flatMap(item => item.written),
    tints: styledIn(page, [HIGHLIGHTED])
      .flatMap(declaredIn)
      .flatMap(item => item.tints),
    opacity: flatOpacitiesIn(page),
    coordinates: overfineIn(page)
  }
}
