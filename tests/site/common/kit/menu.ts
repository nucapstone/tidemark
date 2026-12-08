import { Menu, type Offered, type Offering } from '@tidemark/kit/controls'
import { mount }                             from '@vue/test-utils'
import { h, ref }                            from 'vue'

import { FRAME, after, test as base } from '../harness/mounting.ts'

/**
 * A page whose frames run on the stopped clock, since the machine behind the
 * menu moves the focus and scrolls the list a frame after a key or a press.
 */
export const test = base.extend({ frame: 'clocked' })

export const GROUPS: readonly Offering[] = [
  {
    label   : 'Covered by 2 passes',
    options : [
      { detail: 'St. George', hue: 'var(--tm-apricot-shown)', key: 'clyde', label: 'Port Clyde, St. George', mark: '<svg></svg>', title: 'Port Clyde' },
      { hue: 'var(--tm-celadon-shown)', key: 'portland', label: 'Portland', mark: '<svg></svg>' }
    ]
  },
  { label: 'Covered by no pass', options: [{ hue: 'var(--tm-apricot-shown)', key: 'bath', label: 'Bath', mark: '<svg></svg>' }] }
]

export const UNPICKED: Offered = {
  hue    : 'var(--tm-toronto-shown)',
  key    : 'none',
  label  : 'Every gauge',
  mark   : '<svg></svg>',
  prompt : 'Pick a gauge'
}

/**
 * Runs frames enough for the machine to settle once the list opens, one at a
 * time with the page answering each, since the machine tries to reach the
 * list again each frame until it scrolls, ten times at most.
 */
export async function settled(frames = 12): Promise<void> {
  if (frames === 0) return
  await after(FRAME)
  await settled(frames - 1)
}

/**
 * A menu on the page with `from` picked, beside what it has written back as
 * previews and picks.
 */
export function menu(from = 'portland', unpicked?: Offered) {
  const picked   = ref(from)
  const previews = [] as (string | undefined)[]
  const shown    = mount({
    render: () => h('div', [
      h(Menu, {
        'groups'          : GROUPS,
        'label'           : 'pick another gauge',
        'onPreview'       : (key?: string) => { previews.push(key) },
        'onUpdate:picked' : (key: string) => { picked.value = key },
        'picked'          : picked.value,
        'unpicked'        : unpicked
      }),
      h('button', { class: 'elsewhere' }, 'Elsewhere')
    ])
  }, { attachTo: document.body })
  const panel = shown.find<HTMLElement>('.tm-menu-panel')
  const list  = shown.find<HTMLElement>('.tm-menu-list')
  return {
    chip    : shown.find('.tm-menu-chip'),
    list,
    open    : () => panel.attributes('data-state') === 'open',
    panel,
    picked,
    press   : (key: string) => list.trigger('keydown', { key }),
    previews,
    reached : () => shown.find('.tm-menu-option[data-highlighted]').attributes('aria-label'),
    shown
  }
}
