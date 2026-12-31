// @vitest-environment happy-dom
import { DOMWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'

import { ENTRIES, KEYS, PIECES } from '../../../../../../docs/.vitepress/theme/components/identity/kit/pieces.ts'
import { SCENED } from '../../../../../../docs/.vitepress/theme/components/identity/kit/scenes.ts'
import { after, asking, frames, test } from '../../../../common/harness/mounting.ts'

const placed = (component: object) => mount(component, { attachTo: document.body })

describe('the examples the catalog sets out', () => {
  test.each(PIECES.map(piece => [piece.key, piece] as const))(
    'draws every example %s declares and none it does not',
    (_key, piece) => {
      expect(Object.keys(SCENED[piece.entry].examples[piece.key]!).toSorted()).toStrictEqual(
        piece.examples.map(example => example.name).toSorted()
      )
    }
  )

  test.each(KEYS)('draws no example for a piece %s does not declare', entry => {
    expect(Object.keys(SCENED[entry].examples).toSorted()).toStrictEqual(
      ENTRIES[entry].pieces.map(piece => piece.key).toSorted()
    )
  })

  test.each(KEYS)('sets every piece of %s in its scene, each in an element naming it', entry => {
    const scene = placed(SCENED[entry].scene)
    expect(
      scene
        .findAll('[data-piece]')
        .map(part => part.attributes('data-piece'))
        .toSorted()
    ).toStrictEqual(ENTRIES[entry].pieces.map(piece => piece.key).toSorted())
  })
})

/**
 * Every example and every scene the catalog sets out, under its piece's key
 * and its own name or under its entry's.
 */
const DRAWN = [
  ...PIECES.flatMap(piece =>
    piece.examples.map(
      example => [`${piece.key}: ${example.name}`, SCENED[piece.entry].examples[piece.key]![example.name]!] as const
    )
  ),
  ...KEYS.map(entry => [`the ${entry} scene`, SCENED[entry].scene] as const)
]

describe('each example and scene at work', () => {
  // The frame requested ahead of the presses is the one the clock runs where no press requests one.
  test.each(DRAWN)('changes %s by each button it sets, and stands still where it sets none', async (_name, drawn) => {
    await asking('reduce')
    const shown = placed(drawn)
    const buttons = shown.findAll('button.tm-button')
    await after(1200)
    const before = shown.html()
    requestAnimationFrame(() => null)
    await Promise.all(buttons.map(button => button.trigger('click')))
    frames(1.2)
    await after(1200)
    expect(shown.html() !== before).toBe(buttons.length > 0)
  })
})

describe('the radius the controls scene rings', () => {
  test.each([
    [100, '33 km'],
    [260, '60 km'],
    [-40, '5 km']
  ])('sets the radius from a press at %s px along a 200 px track', async (x, said) => {
    const grip = placed(SCENED.controls.examples.grip!['A Radius']!)
    const track = grip.find('[role="slider"]').element.parentElement!
    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 8))
    track.setPointerCapture = () => null
    await new DOMWrapper(track).trigger('pointerdown', { button: 0, clientX: x, pointerId: 1 })
    expect(grip.find('code').text()).toBe(said)
  })
})

describe('interactive Zag kit examples', () => {
  test('toggles KeyFold, filters and toggles FilterGauges, and opens and closes ModalSheet', async () => {
    const fold = placed(SCENED.controls.examples.collapsible!['A Key Fold']!)
    await fold.get('button').trigger('click')
    expect(fold.get('button').text()).toBe('Hide note')

    const picker = placed(SCENED.controls.examples.combobox!['Filter Gauges']!)
    await picker.get('[data-value="Portland"]').trigger('click')
    await picker.get('[data-value="Bar Harbor"]').trigger('click')
    expect([
      picker.get('[data-value="Portland"]').attributes('aria-selected'),
      picker.get('[data-value="Bar Harbor"]').attributes('aria-selected')
    ]).toStrictEqual(['false', 'true'])

    const modal = placed(SCENED.controls.examples.dialog!['A Modal Sheet']!)
    await modal.get('button').trigger('click')
    expect([modal.get('button').text(), modal.get('[role="dialog"]').attributes('aria-modal')]).toStrictEqual([
      'Close dialog',
      'true'
    ])
    await modal.get('[role="dialog"] button').trigger('click')
    expect(modal.find('[role="dialog"]').exists()).toBe(false)
  })
})
