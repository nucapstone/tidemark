import { ring } from '@tidemark/kit/chrome'
import { Collapsible, Stack } from '@tidemark/kit/controls'
import { useWindowSize } from '@vueuse/core'
import { tv } from 'tailwind-variants/lite'
import { useData, withBase } from 'vitepress'
import { type Ref, type VNode, defineComponent, h, mergeProps, onScopeDispose, ref, watchPostEffect } from 'vue'

import { DEFERS, KIT_KEY, type Readers } from '../../../../lib/shared/site/content-schemas.ts'
import { PIECES, type Walked, lineOf, pathsOf, pieceOf } from './pieces.ts'
import { Count, either } from './count.tsx'
import { SCENED } from './scenes.ts'

/**
 * The card's parts, after the palette's card on the Identity page: a swatch in
 * the hue of the part of the kit the piece belongs to at its left edge,
 * holding the machine over the count of the modules reading the piece, the
 * name and when to reach for it beside the swatch, and a band across its foot
 * opening a well beneath on everything the piece carries. The swatch takes the
 * controls' Toronto, the chrome's Cashmere, the motion's Celadon, or the
 * drawing's Ube, as the palette's series order them.
 */
const PARTS = tv({
  slots: {
    base: '@container relative mt-16 rounded-8 bg-elevated shadow-lift ring-1 ring-rule',
    body: 'col-span-2 grid min-w-0 content-start gap-10 @max-460:col-span-1 @max-460:pl-14',
    caps: 'caps text-quiet',
    example: 'grid gap-8 rounded-6 bg-raised p-12',
    fact: 'grid grid-cols-3 gap-x-20 gap-y-4 py-10 pr-20 hover:bg-tint motion-safe:transition-colors motion-safe:duration-hover @max-460:grid-cols-1 @max-460:pr-16',
    files: 'grid gap-8 *:m-0 *:rounded-6',
    fold: 'grid overflow-clip rounded-b-8 motion-safe:transition-all motion-safe:duration-settle',
    head: 'flex @max-460:flex-col',
    inner: 'min-h-0 overflow-hidden motion-safe:transition-opacity motion-safe:duration-fade',
    label: 'pt-4 pl-14 caps',
    line: 'm-0 overflow-x-auto rounded-6 bg-sunken px-12 py-8 text-13/1.55',
    main: 'grid min-w-0 flex-1 content-start gap-10 px-20 pt-16 pb-20 @max-460:px-16 @max-460:pt-14 @max-460:pb-16',
    name: 'bg-transparent p-0 text-27 text-ink',
    said: 'm-0 text-15/1.55',
    source: 'mt-10 overflow-auto rounded-8',
    stamp: 'tm-stamp whitespace-nowrap text-inherit',
    use: 'm-0 text-16/1.55',
    well: 'bg-page pt-8 pb-14 shadow-well',

    more: [
      'group flex w-full items-center gap-10 bg-raised py-8 pr-16 pl-20 text-left text-ink',
      'hover:bg-tint focus-visible:focus-ring'
    ],
    swatch: [
      'grid w-1/3 content-between justify-items-start gap-16 rounded-tl-8 px-14 pt-14 pb-12',
      'motion-safe:transition-colors motion-safe:duration-settle',
      '@max-460:flex @max-460:w-full @max-460:items-center @max-460:justify-between @max-460:rounded-t-8 @max-460:py-10'
    ],
    toggle: [
      'group flex max-w-full items-center gap-10 justify-self-start rounded-12 py-3 pr-12 pl-3 text-left text-ink',
      'hover:bg-tint focus-visible:focus-ring'
    ]
  },
  variants: {
    entry: {
      chrome: { label: 'text-cashmere-text', swatch: 'bg-cashmere text-dark' },
      controls: { label: 'text-deep', swatch: 'bg-toronto text-ground' },
      drawing: { label: 'text-ube-text', swatch: 'bg-ube text-dark' },
      motion: { label: 'text-celadon-text', swatch: 'bg-celadon text-dark' }
    },
    open: {
      false: { fold: 'grid-rows-shut', inner: 'opacity-0', more: 'rounded-b-8' },
      true: { fold: 'grid-rows-struck', inner: 'opacity-100' }
    }
  }
})

const SLOTS = PARTS()

/**
 * One slot holding a value of every piece's, as wide and as tall as the
 * largest of them, with the one for `shown` faded in as the last fades out,
 * so the words beside and beneath it never move.
 */
const slot = (shown: string, draw: (piece: Walked) => VNode): VNode => (
  <Stack shown={shown}>{{ default: () => PIECES.map(piece => <div key={piece.key}>{draw(piece)}</div>) }}</Stack>
)

const stamp = (piece: Walked): VNode => (
  <span class={SLOTS.stamp()}>{piece.machine ? `Zag ${piece.machine}` : 'Its own'}</span>
)

/**
 * One fact the opened card sets, its label in the margin the swatch sets.
 */
const fact = (piece: Walked, label: string, body: (VNode | null)[]): VNode => (
  <div class={SLOTS.fact()}>
    <span class={PARTS({ entry: piece.entry }).label()}>{label}</span>
    <div class={SLOTS.body()}>{body}</div>
  </div>
)

/**
 * Each example of `piece` at work, beside what it shows.
 */
const examples = (piece: Walked): VNode[] =>
  piece.examples.map(example => (
    <div class={SLOTS.example()} key={example.name}>
      <span class={SLOTS.caps()}>{example.name}</span>
      {h(SCENED[piece.entry].examples[piece.key]![example.name]!)}
      <p class={SLOTS.said()}>{example.says}</p>
    </div>
  ))

/**
 * A control that opens and folds what `fold` holds, a ring beside the two
 * words it trades between, calling `reach` as a pointer comes to rest on it or
 * it takes the focus, as well as when it is pressed.
 */
const toggle = (fold: Collapsible, kind: string, yes: string, no: string, reach: () => void): VNode => (
  <button
    {...mergeProps(fold.trigger, {
      class: kind,
      onClick: reach,
      onFocus: reach,
      onPointerenter: reach
    })}
  >
    {ring()}
    {either(fold.open, yes, no)}
  </button>
)

/**
 * The card's face, the swatch holding the machine over the count beside the
 * name and when to reach for it, every slot holding every piece's words.
 */
const face = (piece: Walked, readers: Readers): VNode => (
  <div class={SLOTS.head()}>
    <div class={PARTS({ entry: piece.entry }).swatch()}>
      {slot(piece.key, stamp)}
      <Count readers={readers} shown={piece.key} />
    </div>
    <div class={SLOTS.main()}>
      {slot(piece.key, one => (
        <code class={SLOTS.name()}>{one.name}</code>
      ))}
      {slot(piece.key, one => (
        <p class={SLOTS.use()}>{one.use}</p>
      ))}
    </div>
  </div>
)

/**
 * Hides every file the page's includes set out in `files` but those `shown`
 * is written in, each file the paragraph naming its path and the code block
 * after it.
 */
function useShownFiles(files: Ref<HTMLElement | undefined>, ready: Ref<boolean>, shown: () => string): void {
  watchPostEffect(() => {
    if (!ready.value) return
    const paths = new Set(pathsOf(pieceOf(shown())))
    let path = ''
    for (const child of files.value?.children ?? []) {
      if (child.tagName === 'P') path = child.querySelector('code')?.textContent ?? ''
      if (child instanceof HTMLElement) child.hidden = !paths.has(path)
    }
  })
}

/**
 * Each source paragraph names one known file and precedes its code block.
 * A fallback page or an incomplete set of files cannot fill the slot.
 */
function sourcesIn(fragment: DocumentFragment, html: string): boolean {
  if ([...fragment.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) return false
  if (fragment.querySelector('script, iframe, object, embed, link, style')) return false
  const expected = new Set(PIECES.flatMap(pathsOf))
  // HTML parsing can close a block that ended inside its code.
  if (!html.trimEnd().endsWith('</div>') || html.match(/<\/code>\s*<\/pre>/gu)?.length !== expected.size) return false
  const children = [...fragment.children]
  if (children.length !== expected.size * 2) return false
  for (let index = 0; index < children.length; index += 2) {
    const label = children[index]!
    const block = children[index + 1]!
    if (
      label.tagName !== 'P' ||
      !expected.delete(label.querySelector('code')?.textContent ?? '') ||
      !block.matches('div') ||
      !block.querySelector('pre > code')?.textContent.trim()
    )
      return false
  }
  return true
}

/**
 * Fetches the markup of the region the page defers in place of the empty block
 * in `files` naming where the site serves it, once, from the first call of
 * `reach`, and settles `ready` once the markup stands, or at once where
 * `files` holds no such block, as the page's own region then stands there. A
 * fetch that fails is tried again on the next call.
 */
function useDeferred(files: Ref<HTMLElement | undefined>): { reach: () => void; ready: Ref<boolean> } {
  const ready = ref(false)
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })
  let reached: Promise<void> | undefined
  const fetched = async (): Promise<void> => {
    const held = files.value?.querySelector(`[${DEFERS}]`)
    if (held) {
      const response = await fetch(withBase(`/${held.getAttribute(DEFERS)}`))
      if (disposed) return
      if (!response.ok) throw new Error(response.statusText)
      const html = await response.text()
      if (disposed || !files.value?.contains(held)) return
      const markup = document.createElement('template')
      markup.innerHTML = html
      if (!sourcesIn(markup.content, html)) throw new Error('Unexpected kit sources')
      held.replaceWith(markup.content)
    }
    ready.value = true
  }
  return {
    reach: () => {
      reached ??= fetched().catch(() => {
        reached = undefined
      })
    },
    ready
  }
}

/**
 * The card beneath the walk, reading out the piece the walk stands on or the
 * one a reader points at, and opening on what the piece stands in place of,
 * its examples at work, the line a widget writes to take it up, and, on
 * request, the files it is written in, which the page's own includes set out
 * in the well and the card shows only the shown piece's of.
 */
export const PieceCard = defineComponent({
  name: 'PieceCard',
  props: { shown: { required: true, type: String } },

  setup(props, { slots }) {
    const readers = useData().frontmatter.value[KIT_KEY] as Readers
    const opened = ref(false)
    const sourced = ref(false)
    const details = new Collapsible(opened)
    const sources = new Collapsible(sourced)
    const files = ref<HTMLElement>()
    const viewport = useWindowSize()
    const deferred = useDeferred(files)
    useShownFiles(files, deferred.ready, () => props.shown)
    return () => {
      const piece = pieceOf(props.shown)
      const parts = PARTS({ open: details.open })
      return (
        <section {...details.root} aria-label={piece.name} class={SLOTS.base()}>
          {face(piece, readers)}
          {toggle(details, parts.more(), 'Fold it away', 'Everything it carries', deferred.reach)}
          <div {...details.content(true)} class={parts.fold()}>
            <div class={parts.inner()} inert={!details.open}>
              <div class={SLOTS.well()}>
                {fact(piece, 'In place of', [<p class={SLOTS.said()}>{piece.replaces}</p>])}
                {fact(piece, 'How it behaves', examples(piece))}
                {fact(piece, 'To take it up', [
                  <pre class={SLOTS.line()}>
                    <code class='bg-transparent p-0'>{lineOf(piece)}</code>
                  </pre>,
                  toggle(sources, SLOTS.toggle(), 'Hide the source', 'Show the source', deferred.reach),
                  <div
                    {...sources.content()}
                    class={SLOTS.source()}
                    hidden={!sources.open || !deferred.ready.value}
                    style={sources.open ? { maxHeight: `${Math.round(viewport.height.value / 2)}px` } : undefined}
                  >
                    <div class={SLOTS.files()} ref={files}>
                      {slots.default?.()}
                    </div>
                  </div>
                ])}
              </div>
            </div>
          </div>
        </section>
      )
    }
  }
})
