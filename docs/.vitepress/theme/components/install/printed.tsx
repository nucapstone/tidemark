import { useClipboard }                            from '@vueuse/core'
import { tv }                                      from 'tailwind-variants/lite'
import { type PropType, type VNode, defineComponent } from 'vue'

import * as replay from '../../../lib/shared/install/replay.ts'

/**
 * The parts of a line the install's terminal prints, each whole lines of
 * output wrapping anywhere but a row of the help's box, which stands whole so
 * the box keeps its shape and the screen scrolls sideways, and the
 * installer's note, set as a note rather than as output. A command line's
 * right margin holds the one time figure its step took, and Copy under a
 * pointer or the focus in place of the time, Copy staying rendered while it
 * is clear so the keyboard's focus still reaches it, and the prompt carries
 * the terminal's steady block cursor.
 */
const PARTS = tv({
  slots: {
    command : 'group/line pr-em-5',
    cursor  : 'ml-1 inline-block h-em-1.2 w-em-0.6 bg-ink opacity-75',
    line    : 'relative min-h-em-1.5 wrap-anywhere',
    margin  : 'absolute top-0 right-0 flex h-em-1.5 items-center gap-6 pl-10 fade-in-vp-code',
    prompt  : 'text-quiet',

    copy: [
      'tm-button tm-button-compact',
      'hovers:not-group-hover/line:not-group-focus-within/line:absolute',
      'hovers:not-group-hover/line:not-group-focus-within/line:right-0',
      'hovers:not-group-hover/line:not-group-focus-within/line:opacity-0'
    ],

    time: 'text-quiet hovers:group-focus-within/line:hidden hovers:group-hover/line:hidden'
  },

  variants: {
    kind: {
      boxed : { line: 'w-max whitespace-pre' },
      note  : { line: 'mt-4 mb-6 border-l-2 border-link bg-raised px-10 py-6 font-text text-14/1.5 whitespace-normal text-quiet italic' },
      plain : { line: 'whitespace-pre-wrap' }
    }
  }
})
/**
 * Each style a line of output sets, in the palette's own text roles.
 */
const STYLED: Readonly<Record<string, string>> = {
  'blue'         : 'text-ube-text',
  'bold'         : 'font-700',
  'bright-green' : 'text-celadon-text',
  'cyan'         : 'text-deep',
  'dim'          : 'opacity-62',
  'green'        : 'text-celadon-text',
  'on-black'     : 'wash-ink/9'
}
/**
 * How far the cursor sits below the baseline, as a terminal's block stands
 * on the line beneath the letters.
 */
const SUNK = { verticalAlign: 'calc(-1 * var(--tm-em-0\\.22))' }
/**
 * The edge a box of the help opens a line on, whose lines stand whole and
 * scroll sideways rather than wrap.
 */
const BOXED = /^[╭│╰]/u

/**
 * One line of output as its runs, each in the classes its styles name.
 */
const outOf = (runs: readonly replay.Run[]): VNode[] => runs.map(run =>
  <span class={run.styles.map(style => STYLED[style])}>{run.text}</span>)


/**
 * The prompt a Mac's default zsh writes, its user, its host, and the folder
 * it stands in.
 */
const promptOf = (dir: string): string => `you@Mac ${dir} % `


/**
 * The line a window opens on, naming when the shell last logged in.
 */
export const loginLine = (login: string): VNode => <div class={PARTS({ kind: 'plain' }).line()}>{login}</div>

/**
 * The line at the prompt of the window the session types in, the command
 * typed so far beside the cursor, or the cursor alone while a command runs.
 */
export function promptLine({ running, typed, typing }: replay.Moment, dir: string): VNode {
  const cursor = <span aria-hidden='true' class={PARTS().cursor()} style={SUNK} />
  if (running) return <div class={PARTS({ kind: 'plain' }).line()}>{cursor}</div>
  return (
    <div class={PARTS({ kind: 'plain' }).line()}>
      <span class={PARTS().prompt()}>{promptOf(dir)}</span>
      {replay.COMMANDS[typing]!.command.slice(0, typed)}
      {cursor}
    </div>
  )
}

/**
 * Every line a window has printed, each command at its prompt beside the one
 * time it took, once it has finished, and Copy in its right margin, which says
 * it has copied for a moment after a press.
 */
export const Printed = defineComponent({
  name  : 'Printed',
  props : {
    count : { required: true, type: Number },
    done  : { required: true, type: Number },
    lines : { required: true, type: Array as PropType<readonly replay.Shown[]> }
  },

  setup(props) {
    const clipboard = useClipboard({ copiedDuring: 1400, legacy: true })
    const copy      = (text: string): VNode => (
      <button
        aria-label={`Copy ${text}`}
        class={PARTS().copy()}
        onClick={() => { void clipboard.copy(text) }}
        type='button'
      >
        {clipboard.copied.value && clipboard.text.value === text ? 'Copied' : 'Copy'}
      </button>
    )
    const lineOf = (line: replay.Shown): VNode => {
      if (line.kind === 'out') {
        const boxed = BOXED.test(line.runs[0]?.text ?? '')
        return (
          <div class={PARTS({ kind: boxed ? 'boxed' : 'plain' }).line()}>
            {line.runs.length > 0 ? outOf(line.runs) : ' '}
          </div>
        )
      }
      if (line.kind !== 'command') {
        return <div class={PARTS({ kind: line.kind === 'note' ? 'note' : 'plain' }).line()}>{line.text}</div>
      }
      return (
        <div class={[PARTS({ kind: 'plain' }).line(), PARTS().command()]}>
          <span class={PARTS().prompt()}>{promptOf(line.dir)}</span>
          {line.text}
          <span class={PARTS().margin()}>
            {line.time && props.done > line.step ? <span class={PARTS().time()}>{line.time}</span> : null}
            {copy(line.text)}
          </span>
        </div>
      )
    }
    return (): VNode[] => props.lines.slice(0, props.count).map(lineOf)
  }
})
