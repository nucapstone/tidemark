import { Stack }                          from '@tidemark/kit/controls'
import { type VNode, defineComponent, h } from 'vue'

import * as commands from '../../../../lib/shared/command/commands.ts'
import { folder }    from '../folder/folder.ts'
import { Panel }     from './panel.ts'
import * as parts    from './parts.ts'

/**
 * A panel where a reader completes each subcommand as a sentence and reads the
 * line to type, and the task that runs it where one does. Each blank opens a
 * folder over the page beneath, whose rows name each value the way a reader
 * knows it, read it in full at their foot, and preview it in the line, so the
 * panel keeps one height whatever a reader picks.
 */
export const CommandLine = defineComponent({
  name: 'CommandLine',

  setup() {
    const panel = new Panel()
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !panel.opened.value) return
      event.preventDefault()
      panel.close()
    }
    const leave = (event: FocusEvent): void => {
      const to = event.relatedTarget as Node | null
      if (to && !panel.root.value?.contains(to)) panel.close(false)
    }

    return (): VNode => h('div', {
      class      : ['tm-command', { 'tm-command-open': panel.folded.value }],
      onFocusout : leave,
      onKeydown  : escape,
      ref        : panel.root,
      style      : { '--tm-command-hue': parts.hueOf(panel.current.value.name) }
    }, [
      parts.tabs(panel),
      h(Stack, { shown: panel.current.value.name }, () => commands.SUBCOMMANDS.map(subcommand =>
        parts.sentence(panel, subcommand, subcommand.name === panel.current.value.name))),
      h('div', { class: 'tm-command-stage' }, [
        h('div', { class: 'language-bash tm-command-block' }, [
          h('button', { 'class': 'copy', 'data-copied': 'Copied', 'title': 'Copy code' }),
          h('span', { class: 'lang' }, 'bash'),
          h('pre', {}, [h('code', {}, parts.line(panel))]),
          parts.task(panel)
        ]),
        h('div', { 'class': 'tm-command-folder', 'hidden': !panel.folded.value, 'id': `${panel.id}-folder` },
          panel.folded.value ? [folder(panel)] : [])
      ]),
      panel.ribbon.value ? h('svg', { 'aria-hidden': 'true', 'class': 'tm-command-ribbon' }, [
        h('path', { d: panel.ribbon.value })
      ]) : null
    ])
  }
})
