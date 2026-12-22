// @vitest-environment happy-dom
import { globSync, readFileSync } from 'node:fs'
import { dirname, join }          from 'node:path'
import { fileURLToPath }          from 'node:url'

import { compile, optimize }                  from '@tailwindcss/node'
import { type SelectorComponent, transform } from 'lightningcss'
import { describe, expect, onTestFinished }   from 'vitest'

import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { after } from '../../../../common/harness/mounting.ts'
import { staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The talk classes one selector calls for: those its ancestor compounds scope it
 * to, and those of the element it styles.
 */
interface Rule {
  scope   : readonly string[]
  subject : readonly string[]
}

/**
 * One class on one element, beside every talk class on the element and on its
 * ancestors.
 */
interface Use {
  held : ReadonlySet<string>
  name : string
}

const STYLES = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../../docs/classroom/presentations/styles'
)
const SHEET = join(STYLES, '2.0/stage/stage.css')

/**
 * The talk classes each way of matching `parts` calls for, one list per
 * alternative an `:is()` or `:where()` opens.
 */
function alternatives(parts: readonly SelectorComponent[]): string[][] {
  return parts.reduce<string[][]>(
    (lists, part) => {
      if (part.type === 'class' && part.name.startsWith('tk-')) return lists.map(list => [...list, part.name])
      if (part.type !== 'pseudo-class' || (part.kind !== 'is' && part.kind !== 'where')) return lists
      const inner = part.selectors.flatMap(alternatives)
      return lists.flatMap(list => inner.map(more => [...list, ...more]))
    },
    [[]]
  )
}

/**
 * Adds to `uses` every talk class now on an element of `root`, once for each set
 * of talk classes it is found among.
 */
function collect(root: Element, uses: Map<string, Use>): void {
  for (const element of [root, ...root.querySelectorAll('*')]) {
    const own = [...element.classList].filter(name => name.startsWith('tk-'))
    if (!own.length) continue
    const held = new Set<string>()
    for (let at: Element | null = element; at; at = at.parentElement) {
      for (const name of at.classList) if (name.startsWith('tk-')) held.add(name)
    }
    const among = [...held].toSorted().join(' ')
    for (const name of own) uses.set(`${name} ${among}`, { held, name })
  }
}

/**
 * Whether `rule` names the class of `use`: as an ancestor, where the element
 * holds the rest of the scope, or as the element it styles, where it holds every
 * class the rule calls for.
 */
function names({ scope, subject }: Rule, { held, name }: Use): boolean {
  const holds = (list: readonly string[]): boolean => list.every(each => held.has(each))
  return holds(scope) && (scope.includes(name) || (subject.includes(name) && holds(subject)))
}

/**
 * One selector's rules, split at its last combinator.
 */
function split(selector: readonly SelectorComponent[]): Rule[] {
  const at = selector.findLastIndex(part => part.type === 'combinator')
  const subjects = alternatives(selector.slice(at + 1))
  return alternatives(selector.slice(0, Math.max(at, 0)))
    .flatMap(scope => subjects.map(subject => ({ scope, subject })))
}

/**
 * The rules of the talk's sheets, with every utility they declare built and
 * their nesting written out.
 */
async function talkRules(): Promise<Rule[]> {
  const sheet = await compile(readFileSync(SHEET, 'utf8'), { base: dirname(SHEET), onDependency: () => {} })
  const declared = globSync('{2.0,corner,stage}/**/*.css', { cwd: STYLES })
    .flatMap(path => [...readFileSync(join(STYLES, path), 'utf8').matchAll(/^@utility (tk-[\w-]+)/gmu)])
    .map(([, name]) => name!)
  const { code } = optimize(sheet.build(declared), { minify: false })
  const found: Rule[] = []
  transform({
    code     : Buffer.from(code),
    filename : SHEET,
    visitor  : {
      Rule: {
        style(rule) {
          found.push(...rule.value.selectors.flatMap(split))
        }
      }
    }
  })
  return found
}

const built = talkRules()

describe('each slide of the 2.0 talk', () => {
  test.for(SLIDES.map(chapter => ({ chapter, name: chapter.slide.name })))(
    'styles every class $name draws with',
    async ({ chapter }) => {
      staging()
      const host = Object.assign(document.createElement('div'), { className: 'tk-layer' })
      document.body.append(host)
      const { recording, slide } = chapter
      const elapsed = (seconds: number, beat: number): number => Math.max(0, seconds - recording.starts[beat]!)
      const scene = new Scene(host, slide, { elapsed })
      onTestFinished(() => {
        scene.dispose()
      })
      const uses = new Map<string, Use>()
      const ends = [...recording.starts.slice(1), recording.total]
      recording.starts.forEach((start, beat) => {
        const end = ends[beat]!
        scene.go(beat, beat === 0, start * 1000)
        for (const share of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
          scene.frame((start + share * (end - start)) * 1000)
          collect(scene.svg, uses)
        }
      })
      const live = staged(slide)
      live.go(0)
      await after(1000)
      collect(live.svg, uses)
      const rules = await built
      const unnamed = [...uses.values()].filter(use => !rules.some(rule => names(rule, use))).map(use => use.name)
      expect([...new Set(unnamed)].toSorted(), `slide ${SLIDES.indexOf(chapter) + 1}, ${slide.name}`)
        .toStrictEqual([])
    }
  )
})
