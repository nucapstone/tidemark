import {
  onClickOutside, useDocumentVisibility, useElementVisibility, usePreferredReducedMotion, whenever
} from '@vueuse/core'
import { useSidebarControl }                  from 'vitepress/dist/client/theme-default/composables/sidebar.js'
import { type VNode, defineComponent, nextTick, ref, watch } from 'vue'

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
          aria-controls='VPSidebarNav' aria-expanded={isOpen.value} aria-label={name} class='tm-rule'
          data-settled={settled.value || undefined} data-wiggling={wiggling.value || undefined}
          onAnimationend={() => { wiggling.value = false }}
          onClick={toggle} ref={element} title={name} type='button'
        >
          <span aria-hidden='true' class={isOpen.value ? 'vpi-chevron-left' : 'vpi-chevron-right'} />
        </button>
      )
    }
  }
})
