import { type VNode } from 'vue'

import * as blanks                    from '../../../../lib/shared/command/blanks.ts'
import * as commands                  from '../../../../lib/shared/command/commands.ts'
import * as readings                  from '../../../../lib/shared/command/readings.ts'
import * as sentences                 from '../../../../lib/shared/command/sentences.ts'
import { ERRANDS, NAMED, type Panel } from '../line/panel.ts'
import { CommandPicker }              from './picker.tsx'

type Blank = Extract<sentences.Piece, { blank: string }>

/**
 * The menu of the subcommands a reader runs at any time, where picking one
 * switches the panel to it.
 */
const errands = (panel: Panel): VNode => (
  <CommandPicker
    help='The subcommands a reader runs whenever one is needed.'
    label='Any time'
    onPick={(value: string) => {
      panel.switched(NAMED.get(value)!)
      void panel.refocus(ERRANDS)
    }}
    onPoint={(value: string | null) => panel.point(null, value)}
    picked={[panel.current.value.name]}
    readings={readings.errands()}
  />
)

/**
 * What the folder the reader has open holds, meaning the rows its option
 * takes, or the menu of errands.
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
    picked   : kind === 'words' ? blanks.namedIn(value) : [value],
    register : (focus: (() => void) | null) => { panel.focusOption = focus }
  }
  switch (kind) {
    case 'words'  : return (
      <CommandPicker
        {...shared}
        noun={sentences.LISTS[option.name]!.noun}
        readings={readings.listed(option.name)}
      />
    )
    case 'number' : return <CommandPicker {...shared} bars={true} focus={false} readings={readings.presets(option)} />
    case 'choice' : return <CommandPicker {...shared} readings={readings.choices(option, labels)} />
  }
}
