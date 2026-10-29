import type { InputProps, Machine, MachineSchema, Service } from '@zag-js/core'
import { normalizeProps, useMachine }                       from '@zag-js/vue'
import { type ComputedRef, type StyleValue, computed, useId } from 'vue'

/**
 * Starts `machine` under the props `props` reads, each time it reads them,
 * with an id of its own, and connects it to the elements a control lays out,
 * so the props of each part come back as the machine's state changes.
 *
 * Args:
 *   machine : The Zag.js machine the control runs on.
 *   connect : The machine's own connection to the parts it drives.
 *   props   : What the machine starts from and writes back through, as the
 *     control's own props set them.
 */
export function useConnected<Schema extends MachineSchema, Api>(
  machine : Machine<Schema>,
  connect : (service: Service<Schema>, normalize: typeof normalizeProps) => Api,
  props   : () => Omit<InputProps<Schema>, 'id'>
): ComputedRef<Api> {
  const id      = useId()
  const service = useMachine(machine, computed(() => ({ ...props(), id }) as InputProps<Schema>))
  return computed(() => connect(service, normalizeProps))
}

/**
 * Keeps the input a machine hides where the control lays it, without the
 * negative margin Zag.js writes into its inline style, since the input is
 * placed absolutely and every length a page writes inline reads a declared
 * value.
 *
 * Args:
 *   input : The props of the input the machine hides.
 */
export const outOfSight = <Props extends { style?: StyleValue }>(input: Props): Props =>
  ({ ...input, style: [input.style, { margin: 0 }] })

/**
 * What a machine hands a part, leaving out the name it would read from a part
 * of the widget no widget lays out.
 */
export function unlabelled<Props extends { 'aria-labelledby'?: unknown }>(props: Props): Omit<Props, 'aria-labelledby'> {
  const { 'aria-labelledby': _, ...part } = props
  return part
}
