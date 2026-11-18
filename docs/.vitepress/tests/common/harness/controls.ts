import type { DOMWrapper, VueWrapper } from '@vue/test-utils'

/**
 * An element a test has found, whether through `find` or through `get`, which
 * leaves out `exists` since it throws where the element is missing.
 */
export type Found = Omit<DOMWrapper<Element>, 'exists'>

type Wrapper = DOMWrapper<Element> | VueWrapper

/**
 * The label of every option the choices inside `wrapper` lay out, in the
 * order the page sets them.
 */
export const optionsIn = (wrapper: Wrapper): DOMWrapper<Element>[] => wrapper.findAll('[data-radio-group-item]')

/**
 * The label of the option picked inside `wrapper`, the first where it holds
 * several choices.
 */
export const pickedIn = (wrapper: Wrapper): DOMWrapper<Element> =>
  wrapper.find('[data-radio-group-item][data-state=checked]')

/**
 * Picks `option`, as the browser checks its radio when a reader presses the
 * label holding it.
 */
export const pick = (option: Found): Promise<void> => option.get('input').trigger('click')

/**
 * Presses `key` on the radio of the option picked inside `wrapper`, which
 * holds the focus while its option is picked.
 */
export const pressOn = (wrapper: Wrapper, key: string): Promise<void> =>
  pickedIn(wrapper).get('input').trigger('keydown', { key })

/**
 * Presses `key` on `slider` once the focus has reached it, as a reader's key
 * reaches a slider only once they have moved the focus there, and the machine
 * behind it takes keys only while it holds the focus.
 */
export async function stepOn(slider: Found, key: string): Promise<void> {
  await slider.trigger('focusin')
  await slider.trigger('keydown', { key })
}

/**
 * The state Zag.js marks a part with, checked where `on` holds and unchecked
 * otherwise, such as a radio picked or a switch turned on.
 */
export const stateOf = (on: boolean): 'checked' | 'unchecked' => on ? 'checked' : 'unchecked'
