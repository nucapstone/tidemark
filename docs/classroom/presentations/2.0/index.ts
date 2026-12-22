/**
 * The 2.0 talk's page: what every slide draws from, declared once for the
 * page, and the step-through playing the talk on one stage, which the page
 * keeps until it closes.
 */
// First, so the layer order is declared before any sheet opens `legacy` below Tailwind's property fallbacks.
import '../styles/2.0/stage/stage.css'
import 'katex/dist/katex.min.css'
import 'virtual:tidemark-faces.css'
import 'virtual:tidemark-recorder.css'
import 'virtual:tidemark-letters.css'

import { Deck } from '../deck/deck.ts'
import { define } from '../stage/defs.ts'
import { TALK } from './talk/talk.ts'

define(document.body)

export const DECK = new Deck(document.querySelector<HTMLElement>('[data-deck]')!, TALK)
