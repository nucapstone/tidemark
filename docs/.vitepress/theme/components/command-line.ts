import { type VNode, defineComponent, h, ref, shallowRef } from 'vue'

import * as commands from '../../lib/shared/commands.ts'

/**
 * A command line set as the site sets every code block, so VitePress's own
 * click handler copies it.
 */
const block = (text: string): VNode => h('div', { class: 'language-bash' }, [
  h('button', { class: 'copy', 'data-copied': 'Copied', title: 'Copy code' }),
  h('span', { class: 'lang' }, 'bash'),
  h('pre', {}, [h('code', {}, text)])
])

/**
 * A line of text whose backticks mark code, as a docstring writes it, set as
 * text beside a code element for each marked span.
 */
const inline = (text: string): (VNode | string)[] =>
  text.split('`').map((part, index) => index % 2 === 1 ? h('code', {}, part) : part)

/**
 * The control a reader sets one option through, a box for a flag, a list for a
 * closed set, and a field for anything else.
 *
 * Args:
 *   option : The option the control sets.
 *   value  : What the reader has set it to.
 *   set    : What takes the reader's new value.
 */
function control(
  option : commands.Option,
  value  : commands.Setting,
  set    : (to: commands.Setting) => void
): VNode {
  const named = { 'aria-label': option.name, class: 'tm-command-control' }
  if (option.flag) {
    return h('input', {
      ...named,
      checked  : value,
      onChange : (event: Event) => set((event.target as HTMLInputElement).checked),
      type     : 'checkbox'
    })
  }
  if (option.choices.length > 0) {
    return h('select', {
      ...named,
      onChange : (event: Event) => set((event.target as HTMLSelectElement).value),
      value    : value
    }, option.choices.map(choice => h('option', { value: choice }, choice)))
  }
  return h('input', {
    ...named,
    onInput     : (event: Event) => set((event.target as HTMLInputElement).value),
    placeholder : option.positional ? 'Words, separated by spaces' : option.default ?? '',
    spellcheck  : false,
    type        : 'text',
    value       : value
  })
}

/**
 * What an option comes to when a reader leaves it out, in the words the
 * command page's table uses.
 */
function defaulted(option: commands.Option): (VNode | string)[] {
  if (option.required) return ['Required']
  if (option.flag) return ['Off']
  return option.default === null ? ['Optional'] : ['Default ', h('code', {}, option.default)]
}

/**
 * One option as the panel lists it, its name beside the control that sets it,
 * then what it accepts, what it comes to when left out, and what it sets.
 */
const row = (option: commands.Option, value: commands.Setting, set: (to: commands.Setting) => void): VNode =>
  h('li', { class: 'tm-command-option' }, [
    h('label', { class: 'tm-command-name' }, [h('code', {}, option.name), control(option, value, set)]),
    h('p', { class: 'tm-command-takes' }, [...inline(option.accepts), ' · ', ...defaulted(option)]),
    h('p', { class: 'tm-command-help' }, inline(option.help))
  ])

/**
 * What the panel says in place of a task line, which is why the subcommand's
 * task no longer runs what the reader has set, or that no task runs it.
 */
function untasked(subcommand: commands.Subcommand): VNode {
  const { task } = subcommand
  const reason   = task?.passes ? 'sets these options otherwise' : 'passes on nothing typed after it'
  const said     = task ? `\`mise run ${task.name}\` ${reason}.` : 'No `mise` task runs this subcommand.'
  return h('p', { class: 'tm-command-untasked' }, inline(said))
}

/**
 * A panel where a reader picks a subcommand and sets its options, and reads
 * the full line they would type beside the `mise` task that runs the same
 * thing, where one does. Each subcommand starts where its task runs it.
 */
export const CommandLine = defineComponent({
  name: 'CommandLine',

  setup() {
    const shown  = shallowRef(commands.SUBCOMMANDS[0]!)
    const chosen = ref(commands.started(shown.value))

    const pick = (subcommand: commands.Subcommand): void => {
      shown.value  = subcommand
      chosen.value = commands.started(subcommand)
    }

    return (): VNode => {
      const subcommand = shown.value
      const tasked     = commands.tasked(subcommand, chosen.value)
      return h('div', { class: 'tm-command' }, [
        h('div', { 'aria-label': 'Subcommand', class: 'tm-command-picks', role: 'group' },
          commands.SUBCOMMANDS.map(one => h('button', {
            'aria-pressed' : one === subcommand,
            class          : 'tm-command-pick',
            onClick        : () => pick(one),
            type           : 'button'
          }, one.name.replace(/^\S+ /u, '')))),
        h('p', { class: 'tm-command-says' }, inline(subcommand.summary)),
        h('div', { class: 'tm-command-run' }, [
          h('p', { class: 'tm-caps' }, 'The line to type'),
          block(commands.line(subcommand, chosen.value)),
          h('p', { class: 'tm-caps' }, 'The task that runs it'),
          tasked ? block(tasked) : untasked(subcommand)
        ]),
        subcommand.options.length === 0
          ? h('p', { class: 'tm-command-help' }, 'It takes no options.')
          : h('ul', { class: 'tm-command-options' }, subcommand.options.map(option =>
            row(option, chosen.value[option.name] ?? '', to => {
              chosen.value = { ...chosen.value, [option.name]: to }
            })))
      ])
    }
  }
})
