import { type VNode, h } from 'vue'

import * as blanks         from '../../../../lib/shared/command/blanks.ts'
import * as commands       from '../../../../lib/shared/command/commands.ts'
import * as readings       from '../../../../lib/shared/command/readings.ts'
import * as sentences      from '../../../../lib/shared/command/sentences.ts'
import { CommandCalendar } from './calendar.ts'
import { ERRANDS, NAMED, type Panel } from '../panel.ts'
import { CommandPicker }   from './picker.ts'

type Blank = Extract<sentences.Piece, { blank: string }>

/**
 * The calendar the blank for a day opens, with the day's own month on the
 * span's inside and the day the subcommand's task sets ringed.
 */
function calendarOf(panel: Panel, option: commands.Option): VNode {
  const late = option.name === '--end'
  return h(CommandCalendar, {
    count   : panel.count.value,
    label   : `Pick the day for ${option.name}`,
    late,
    onPick  : (day: string) => panel.pick(option, day),
    onPoint : (day: string | null) => panel.point(option, day),
    pinned  : panel.current.value.task?.sets[option.name] ?? null,
    span    : ['--start', '--end'].map(name => String(panel.chosen.value[name] ?? '')).filter(Boolean),
    taskDay : late ? 'the task’s last day' : 'the task’s first day',
    value   : String(commands.valueOf(panel.chosen.value, option))
  })
}

/**
 * The menu of the subcommands a reader runs at any time, where picking one
 * switches the panel to it.
 */
const errands = (panel: Panel): VNode => h(CommandPicker, {
  help     : 'The subcommands a reader runs whenever one is needed.',
  label    : 'Any time',
  onPick   : (value: string) => {
    panel.switched(NAMED.get(value)!)
    void panel.refocus(ERRANDS)
  },
  onPoint  : (value: string | null) => panel.point(null, value),
  picked   : [panel.current.value.name],
  readings : readings.errands()
})

/**
 * What the folder the reader has open holds, meaning the rows or the calendar
 * its option takes, or the menu of errands.
 */
export function folder(panel: Panel): VNode | null {
  const name   = panel.opened.value
  const option = name ? panel.optionOf(name) : undefined
  if (name === ERRANDS) return errands(panel)
  if (!option) return null
  const kind   = blanks.kindOf(option)
  const value  = String(commands.valueOf(panel.chosen.value, option))
  const labels = sentences.SENTENCES[panel.current.value.name]!.find((part): part is Blank =>
    typeof part === 'object' && 'blank' in part && part.blank === option.name)?.labels
  const shared = {
    fallback : option.default,
    help     : option.help.split(/(?<=\.)\s/u)[0]!,
    label    : option.name,
    onPick   : (picked: string) => panel.pick(option, picked),
    onPoint  : (pointed: string | null) => panel.point(option, pointed),
    picked   : kind === 'words' ? blanks.namedIn(value) : [value]
  }
  switch (kind) {
    case 'date'   : return calendarOf(panel, option)
    case 'words'  : return h(CommandPicker, {
      ...shared,
      noun     : sentences.LISTS[option.name]!.noun,
      readings : readings.listed(option.name)
    })
    case 'number' : return h(CommandPicker, {
      ...shared,
      bars     : true,
      focus    : false,
      readings : readings.presets(option)
    })
    case 'choice' : return h(CommandPicker, { ...shared, readings: readings.choices(option, labels) })
  }
}
