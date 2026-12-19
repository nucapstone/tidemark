import { Stack }                       from '@tidemark/kit/controls'
import { tv }                          from 'tailwind-variants/lite'
import { type VNode, defineComponent } from 'vue'

import * as sentences from '../../../../lib/shared/command/sentences.ts'
import { folder }     from '../folder/folder.tsx'
import { Panel }      from './panel.ts'
import * as parts     from './parts.tsx'
import { task }       from './task.tsx'

/**
 * The panel's parts, each tint mixed from the hue the panel hands its parts:
 * the tabs and the sentence over the line, set in a block of fixed height
 * that scrolls where the line outgrows it, each turned row hanging past its
 * first characters, beside the task that runs it, and the folder a blank
 * opens set over the task row and the page beneath, so the panel keeps its
 * height, with the ribbon joining the open blank to the words it sets. The
 * block takes the folder's pocket and its language label fades while a folder
 * is open.
 */
const PARTS = tv({
  slots: {
    base   : '@container relative z-5 mt-24 mb-32 grid grid-cols-1 gap-17.6 inked-58 pocketed-15',
    block  : 'm-0 overflow-visible motion-safe:transition-colors',
    code   : 'w-auto pl-line-hang -indent-line-turn whitespace-pre-wrap',
    folder : 'absolute inset-x-0 top-112 z-3 h-204 rounded-b-8 bg-hue-pocket motion-safe:animate-folder-opens @max-480:top-160',
    lang   : 'motion-safe:transition-opacity',
    path   : 'fill-hue-pocket',
    ribbon : 'pointer-events-none absolute inset-0 z-0 size-full overflow-visible',
    stage  : 'relative z-1',

    lines: [
      'h-112 scrollbar-thin overflow-x-hidden overflow-y-auto overscroll-contain',
      '@max-480:h-160'
    ]
  },
  variants: {
    open: { true: { block: 'bg-hue-pocket', lang: 'opacity-0' } }
  }
})

/**
 * A panel where a reader completes each subcommand it offers as a sentence and
 * reads the line to type, and the task that runs it where one does. Each blank
 * opens a folder over the page beneath, whose rows name each value the way a
 * reader knows it, read it in full at their foot, and preview it in the line,
 * so the panel keeps one height whatever a reader picks.
 */
export const CommandLine = defineComponent({
  name: 'CommandLine',

  setup() {
    const panel  = new Panel()
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !panel.opened.value) return
      event.preventDefault()
      panel.close()
    }
    const leave = (event: FocusEvent): void => {
      const to = event.relatedTarget as Node | null
      if (to && !panel.root.value?.contains(to)) panel.close(false)
    }

    return (): VNode => {
      const slots = PARTS({ open: panel.folded.value })
      return (
        <div
          {...panel.tabs.root}
          class={slots.base()}
          onFocusout={leave}
          onKeydown={escape}
          ref={panel.root}
          style={{ '--tm-hue': parts.hueOf(panel.current.value.name) }}
        >
          {parts.tabs(panel)}
          <Stack shown={panel.current.value.name}>
            {{
              default: () => sentences.OFFERED.map(subcommand =>
                parts.sentence(panel, subcommand, subcommand.name === panel.current.value.name))
            }}
          </Stack>
          <div class={slots.stage()}>
            <div class={['language-bash', slots.block()]}>
              <button class='copy' data-copied='Copied' title='Copy code' />
              <span class={['lang', slots.lang()]}>bash</span>
              <pre class={slots.lines()}><code class={slots.code()}>{parts.line(panel)}</code></pre>
              {task(panel)}
            </div>
            <div class={slots.folder()} hidden={!panel.folded.value} id={`${panel.id}-folder`}>
              {panel.folded.value ? [folder(panel)] : []}
            </div>
          </div>
          {panel.ribbon.value
            ? <svg aria-hidden='true' class={slots.ribbon()}><path class={slots.path()} d={panel.ribbon.value} /></svg>
            : null}
        </div>
      )
    }
  }
})
