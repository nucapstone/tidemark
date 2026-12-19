import {
  onClickOutside, useDocumentVisibility, useElementVisibility, usePreferredReducedMotion, whenever
} from '@vueuse/core'
import { tv }                                                 from 'tailwind-variants/lite'
import { useSidebarControl }                                  from 'vitepress/dist/client/theme-default/composables/sidebar.js'
import { type VNode, defineComponent, nextTick, ref, watch }  from 'vue'

/**
 * The parts of the rule along a splash's left edge: hidden below the sidebar
 * breakpoint, fixed from the nav bar to the foot of the window above it, with
 * its chevron centered inside.
 */
const PARTS = tv({
  slots: {
    base: [
      'tm-rule fixed top-vp-nav bottom-0 left-0 hidden w-26 cursor-pointer place-items-center',
      'border-0 border-r-2 border-r-rule bg-vp-sidebar p-0 text-ink hover:border-r-link',
      'hover:text-link focus-visible:outline-2 focus-visible:-outline-offset-2',
      'focus-visible:outline-link aria-expanded:border-r-transparent 60:grid',
      'motion-safe:transition motion-safe:duration-lead aria-expanded:motion-safe:duration-settle'
    ],
    icon: 'size-16'
  }
})()

/**
 * The stacking order the rule stands at, one step above VitePress's sidebar.
 */
const OVER_SIDEBAR = { zIndex: 'calc(var(--vp-z-index-sidebar) + var(--tm-stack-1))' }

/**
 * The rule along the window's left edge under the bar, in the sidebar's own
 * color, which brings the default theme's sidebar over a splash from the width
 * at which the theme lays the sidebar beside the page, moving focus into it,
 * and stands at the open sidebar's edge to take it away again, named by what a
 * press does, focus coming back to the rule where it was in the sidebar. A
 * press outside the open sidebar closes it, the press still reaching what it
 * lands on. Once a visit, as the rule first shows on screen
 * with the page's tab in front, the hidden sidebar peeks out past the edge and
 * slides home, unless the reader prefers reduced motion.
 */
export const SidebarRule = defineComponent({
  name: 'SidebarRule',

  setup() {
    const { close, isOpen, toggle } = useSidebarControl()
    const element                   = ref<HTMLButtonElement>()
    const shown                     = useElementVisibility(element)
    const visibility                = useDocumentVisibility()
    const motion                    = usePreferredReducedMotion()
    const settled                   = ref(false)
    const wiggling                  = ref(false)
    whenever(() => shown.value && visibility.value === 'visible', () => {
      wiggling.value = motion.value === 'no-preference'
      settled.value  = true
    }, { once: true })
    onClickOutside(element, () => { if (shown.value) close() }, { ignore: ['.VPSidebar'] })
    watch(isOpen, open => {
      if (!shown.value) return
      if (open) void nextTick(() => { document.querySelector<HTMLElement>('#VPSidebarNav')?.focus() })
      else if (document.activeElement?.closest('.VPSidebar')) element.value?.focus()
    })
    return (): VNode => {
      const name = isOpen.value ? 'Hide sidebar' : 'Show sidebar'
      return (
        <button
          aria-controls='VPSidebarNav' aria-expanded={isOpen.value} aria-label={name} class={PARTS.base()}
          data-settled={settled.value || undefined} data-wiggling={wiggling.value || undefined}
          onAnimationend={() => { wiggling.value = false }}
          onClick={toggle} ref={element} style={OVER_SIDEBAR} title={name} type='button'
        >
          <span aria-hidden='true' class={[PARTS.icon(), isOpen.value ? 'vpi-chevron-left' : 'vpi-chevron-right']} />
        </button>
      )
    }
  }
})
