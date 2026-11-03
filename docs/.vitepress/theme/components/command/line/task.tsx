import { vFit }                       from '@tidemark/kit/chrome'
import { tv }                         from 'tailwind-variants/lite'
import { type VNode, withDirectives } from 'vue'

import * as commands  from '../../../../lib/shared/command/commands.ts'
import { listed }     from '../../../../lib/shared/common/listed.ts'
import type { Panel } from './panel.ts'

/**
 * The task row's parts, inside the block, clear of the copy button where a
 * pointer can reach it and hidden while a folder covers it: a label, the
 * task's line cut short on an ellipsis where its row leaves it too little
 * room, or a note naming what the task cannot hand on, and a pill copying the
 * line or dropping the step, each tint mixed from the hue the panel hands its
 * parts.
 */
const PARTS = tv({
  slots: {
    label : 'tm-caps flex-none rounded-3 px-5 py-2 text-9.6 text-quiet inset-ring-1 inset-ring-rule',
    row   : 'flex h-36 items-center gap-10 border-t px-24 @max-480:pl-16 hovers:pr-53.6',

    copy: [
      'tm-caps flex-none cursor-pointer rounded-pill px-10 py-2 text-hue-ink hover:wash-hue/26',
      'focus-visible:wash-hue/26 focus-visible:outline-none motion-safe:transition-colors motion-safe:duration-hover'
    ],
    line: [
      'w-auto min-w-0 flex-auto overflow-hidden bg-transparent p-0 indent-0 font-numerals text-12/normal',
      'text-ellipsis whitespace-nowrap text-ink'
    ],
    note: [
      'min-w-0 flex-auto overflow-hidden font-text text-13.5 leading-28 whitespace-nowrap text-quiet italic',
      '*:w-auto *:bg-transparent *:pl-line-hang *:-indent-line-turn *:font-numerals *:text-12/normal',
      '*:whitespace-pre-wrap *:text-ink *:not-italic'
    ]
  },
  variants: {
    open     : { true: { row: 'invisible' } },
    untasked : { false: { row: 'border-t-rule' }, true: { row: 'border-t-transparent' } },
    use      : { true: { copy: 'ringed-hue-ink/55' } }
  }
})

const SLOTS = PARTS()

/**
 * The task row inside the block, which offers the task's own line to copy where
 * it runs exactly what the reader has set, and otherwise names what the task
 * cannot hand on beside the step that drops it. Where no task runs the
 * subcommand, the row stays empty and keeps its room.
 */
export function task(panel: Panel): VNode {
  const current = panel.current.value
  const state   = commands.taskState(current, panel.chosen.value)
  const row     = PARTS({ open: panel.folded.value, untasked: state.kind === 'none' }).row()
  if (state.kind === 'none') return <div class={row} data-task={state.kind} />
  const label = <span class={SLOTS.label()}>task</span>
  if (state.kind === 'same') {
    return (
      <div class={row} data-task={state.kind}>
        {label}
        <code class={SLOTS.line()}>{state.line}</code>
        <button class={SLOTS.copy()} onClick={() => { void panel.clipboard.copy(state.line) }} type='button'>
          {panel.clipboard.copied.value ? 'copied' : 'copy'}
        </button>
      </div>
    )
  }
  const run   = `\`mise run ${state.task}\``
  const named = state.options.map(option => `\`${option.name}\``)
  const forms = [`${run} runs it without ${listed(named, 'disjunction')}`, run]
  return (
    <div class={row} data-task={state.kind}>
      {label}
      {withDirectives(<span class={SLOTS.note()} />, [[vFit, { last: true, readings: forms }]])}
      <button
        class={PARTS({ use: true }).copy()}
        onClick={() => {
          panel.chosen.value = commands.started(current)
        }}
        type='button'
      >
        drop it
      </button>
    </div>
  )
}
