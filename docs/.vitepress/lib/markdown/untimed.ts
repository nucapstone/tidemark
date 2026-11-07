import type { MarkdownOptions } from 'vitepress'

/**
 * Turns off the limit Shiki sets on how long it tokenizes one line, which stops
 * a line at 500 ms by default and leaves the rest of it in one token, so a code
 * block highlights the same however busy the machine building it is. Shiki
 * passes these options on to its tokenizer, which reads a limit of 0 as none.
 */
export const untimed: NonNullable<MarkdownOptions['codeTransformers']>[number] = {
  name       : 'tidemark:untimed',
  preprocess : (_code, options) => { options.tokenizeTimeLimit = 0 }
}
