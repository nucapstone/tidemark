import { type ShallowRef, type VNode, defineComponent, shallowRef } from 'vue'

import { Flow } from './flow.ts'
import { useGate } from './gate.tsx'
import type { Laid } from './painter.ts'

/**
 * The host as a button the reader holds, by pointer or by the space or the
 * enter key, the host refusing every request while `holding` stands.
 */
const hostOf = (holding: ShallowRef<boolean>) => {
  const hold = (event: PointerEvent): void => {
    (event.currentTarget as Element).setPointerCapture(event.pointerId)
    holding.value = true
  }
  const letGo = (): void => { holding.value = false }
  const press = (event: KeyboardEvent): void => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    holding.value = true
  }

  return ({ hostX, width, y0, y1 }: Laid): VNode => {
    const x  = hostX + 4
    const w  = width - hostX - 16
    const mx = x + w / 2
    const my = (y0 + y1) / 2
    return (
      <g
        aria-label='Hold to refuse every request the host gets'
        aria-pressed={holding.value}
        class='cursor-pointer outline-none'
        onKeydown={press}
        onKeyup={letGo}
        onLostpointercapture={letGo}
        onPointercancel={letGo}
        onPointerdown={hold}
        onPointerup={letGo}
        role='button'
        style={{ touchAction: 'none' }}
        tabindex={0}
      >
        <rect
          class={[holding.value ? 'fill-apricot-shown stroke-apricot-shown' : 'fill-raised stroke-link', 'stroke-2 motion-safe:transition-colors motion-safe:duration-fade']}
          height={y1 - y0}
          rx={6}
          width={w}
          x={x}
          y={y0}
        />
        <text class={[holding.value ? 'fill-page' : 'fill-link', 'pointer-events-none caps font-600']} text-anchor='middle' transform={`rotate(90 ${mx} ${my})`} x={mx} y={my + 4}>
          {holding.value ? 'Refusing' : 'Hold to refuse'}
        </text>
      </g>
    )
  }
}

/**
 * The CO-OPS throttle as a live toy fetch, with the reader standing in for the
 * host's load. Holding the host refuses whatever lands, so the door narrows to
 * one and the wait climbs the ladder, and letting go lets the answers open the
 * door again one round at a time.
 */
export const CoopsThrottle = defineComponent({
  name: 'CoopsThrottle',

  setup() {
    const holding = shallowRef(false)
    const gate    = useGate(new Flow(() => holding.value))
    const host    = hostOf(holding)
    return (): VNode => gate.plate(host, 'Requests crossing from the fetch to a host a reader can hold to refuse them all')
  }
})
