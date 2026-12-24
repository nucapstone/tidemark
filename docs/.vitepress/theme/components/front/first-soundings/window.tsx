import { Stack }           from '@tidemark/kit/controls'
import { tv }              from 'tailwind-variants/lite'
import { withBase }        from 'vitepress'
import type { Ref, VNode } from 'vue'

import * as plateSchemas   from '../../../../lib/shared/front/plate/schemas.ts'
import { lock }            from '../../identity/emblems/browser.tsx'
import { type Held, LIVE } from './live.tsx'

/**
 * The parts of the window beside the staff, a browser's frame on the bubble's
 * own surface, its chrome a shade of First Soundings' ink. Beside the staff it
 * stretches to stand as tall as the staff. The toolbar holds the window's
 * three buttons, quiet rings since the window is the page's own, and the
 * address field with the page's minutes stamped at its end, and the bookmarks
 * bar sets the section's other pages as stamps. The window inside stands as
 * tall as its tallest feature, since every section's feature stands in it at
 * once. The window ends on a card naming the page a section opens on in the
 * display face, with its arrow at the card's end, and the whole card takes the
 * press, since the title's link covers it. Each of the card's lines stands as
 * tall as its letters whatever it says, cut short rather than wrapped, so the
 * card stands 64 pixels tall, and its ring stands inside its edge, following
 * the window's lower corners.
 */
const PARTS = tv({
  slots: {
    alone   : 'caps text-quiet',
    base    : 'flex shrink-0 grow basis-auto flex-col overflow-hidden rounded-10 border edge-cashmere-text/50 on-sheer',
    field   : 'min-w-0 flex-1',
    hint    : 'm-0 min-h-line truncate text-14 leading-20 text-quiet',
    holding : 'm-0 min-h-line truncate text-14 leading-20 text-ink',
    host    : 'text-ink',
    layer   : 'flex h-full min-w-0 flex-col justify-center',
    light   : 'size-10 rounded-pill ringed-cashmere-text/50 inset-ring-1.25',
    lights  : 'inline-flex flex-none gap-6',
    lock    : 'size-12 flex-none fill-none stroke-current',
    marked  : 'flex min-h-34 flex-wrap items-center gap-6 px-12 py-5',
    marks   : 'border-y edge-cashmere-text/35 wash-cashmere-text/7',
    minutes : 'flex-none tm-stamp px-6 pt-4 pb-3',
    panel   : 'tm-bubble flex min-w-0 flex-col max-48:hidden',
    path    : 'min-w-0 flex-1 truncate',
    says    : 'col-start-1 min-w-0',
    toolbar : 'flex items-center gap-12 wash-cashmere-text/7 py-6 pr-7 pl-12',
    window  : 'flex shrink-0 grow basis-auto overflow-hidden on-sheer *:flex-1',

    address: [
      'm-0 flex h-32 items-center gap-7 rounded-8 on-sheer pr-5 pl-11 font-numerals text-14/1.3 text-quiet',
      'ringed-cashmere-text/35'
    ],

    card: [
      'relative grid grid-cols-tile gap-x-16 gap-y-4 rounded-b-9 border-t edge-cashmere-text/35 px-12 pt-7 pb-8',
      'wash-cashmere-text/9 has-hover:wash-cashmere-text/15 motion-safe:transition-colors motion-safe:duration-hover',
      'has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 has-focus-visible:outline-cashmere-text',
      'after:col-start-2 after:row-start-1 after:row-end-3 after:self-center after:text-20 after:text-cashmere-text',
      'after:content-opens motion-safe:after:transition-transform motion-safe:after:duration-hover',
      'has-hover:after:translate-x-3 has-focus-visible:after:translate-x-3'
    ],

    mark: [
      'tm-stamp px-7 pt-4 pb-3 text-cashmere-text no-underline motion-safe:transition-colors motion-safe:duration-hover',
      'hover:wash-cashmere-text/14 focus-visible:outline-2 focus-visible:outline-offset-2',
      'focus-visible:outline-cashmere-text'
    ],

    page: [
      'col-start-1 font-title text-17 leading-24 font-400 whitespace-nowrap text-cashmere-text no-underline',
      'before:absolute before:inset-0 focus-visible:outline-none'
    ]
  }
})()

/**
 * The minutes a page takes to read, as its stamp names them.
 */
const minutes = (page: plateSchemas.SectionPage): string => `${page.minutes} min`

/**
 * The card along the window's foot, a link to the page `opener` names whose
 * box covers the card, with the hint over the page's title until a reader
 * holds something in the window, then what the page opens on, read out as it
 * changes. The link opens the page from the first paint, and once a reader
 * holds something, opens it at what they hold.
 */
const paged = (hint: string, opener: plateSchemas.SectionPage, held?: Held): VNode => (
  <div class={PARTS.card()}>
    <Stack aria-live='polite' class={PARTS.says()} data-sounding='says' shown={held ? 'held' : 'idle'}>
      {{
        default: () => [
          <p class={PARTS.hint()} key='idle'>{hint}</p>,
          <p class={PARTS.holding()} key='held'>{held ? `Opens ${held.holding}` : ''}</p>
        ]
      }}
    </Stack>
    <a
      aria-label={`Open ${opener.title} ${held?.holding ?? ''}`.trim()}
      class={PARTS.page()}
      data-sounding='page'
      href={withBase(held?.href ?? opener.link)}
    >
      {opener.title}
    </a>
  </div>
)

/**
 * One slot per section stacked in place, so what the window's frame says
 * keeps one height whichever section a reader reaches.
 */
const perSection = (
  at   : number,
  cls  : string,
  name : string,
  each : (section: plateSchemas.Sounded) => VNode
): VNode => (
  <Stack class={cls} data-sounding={name} shown={at}>
    {{ default: () => plateSchemas.SOUNDINGS.map((section, index) => <div key={index}>{each(section)}</div>) }}
  </Stack>
)

/**
 * The page's title as a stamp names it, without the article a title opens on.
 */
const stamped = (page: plateSchemas.SectionPage): string => page.title.replace(/^The /u, '')

/**
 * What the window shows, meaning the address the site publishes at, the
 * section reached, what the page card says until a reader holds something
 * there and where what they hold leads, each section's plate, and the
 * reference the window's frame takes.
 */
export interface Opened {
  address : string
  at      : number
  framed  : Ref<HTMLElement | undefined>
  hint    : string
  plates  : plateSchemas.Plates
  held?   : Held
}

/**
 * A browser's window open on the page a section opens on, the section's own
 * feature in it. Its toolbar holds the address field, the page's minutes
 * stamped at the field's end, its bookmarks bar holds the section's other
 * pages as stamps, and a card along its foot links the page by its title, the
 * line over the title saying what to do in the window until a reader holds
 * something there, then what the page opens on. Every section's feature
 * stands in the window at once, so it keeps one height as a reader moves
 * between rungs.
 */
const sectionWindow = ({ address, at, framed, held, hint, plates }: Opened, inside: VNode): VNode => (
  <div class={PARTS.base()} data-sounding='browser' ref={framed}>
    <div class={PARTS.toolbar()}>
      <span aria-hidden='true' class={PARTS.lights()}>
        <i class={PARTS.light()} />
        <i class={PARTS.light()} />
        <i class={PARTS.light()} />
      </span>
      {perSection(at, PARTS.field(), 'field', ({ slug }) => {
        const { opener } = plates[slug]
        return (
          <p class={PARTS.address()}>
            {lock(PARTS.lock())}
            <span class={PARTS.path()}>
              <span class={PARTS.host()} data-sounding='host'>{address}</span>
              {opener.link}
            </span>
            <span class={PARTS.minutes()}>{minutes(opener)}</span>
          </p>
        )
      })}
    </div>
    {perSection(at, PARTS.marks(), 'marks', ({ label, slug }) => {
      const { others } = plates[slug]
      const marked = others.map(page => (
        <a aria-label={`${page.title}, ${minutes(page)}`} class={PARTS.mark()} href={withBase(page.link)}>
          {stamped(page)}
        </a>
      ))
      return (
        <nav aria-label={`The other pages of ${label}`} class={PARTS.marked()}>
          {marked.length > 0 ? marked : <span class={PARTS.alone()}>{`${label} has one page`}</span>}
        </nav>
      )
    })}
    <div class={PARTS.window()}>{inside}</div>
    {paged(hint, plates[plateSchemas.SOUNDINGS[at]!.slug].opener, held)}
  </div>
)

/**
 * The window beside the staff, named for the section reached and described by
 * what that section holds, every section's feature standing in it at once, a
 * feature calling `hold` with where a reader's use of it leads.
 *
 * Args:
 *   opened : What the window shows, the hint read for a device that touches
 *     where `touch` holds and for one that points elsewhere.
 *   id     : What the line describing the window is named by.
 *   hold   : What takes where a section's feature leads, by its slug.
 *   touch  : Whether the reader's device only touches.
 */
export function panelOf(
  opened : Omit<Opened, 'hint'>,
  id     : string,
  hold   : (slug: plateSchemas.Sounded['slug'], held: Held) => void,
  touch  : boolean,
  panel? : string
): VNode {
  const section = plateSchemas.SOUNDINGS[opened.at]!
  return (
    <div aria-describedby={id} aria-label={section.label} class={PARTS.panel()} id={panel} role='region'>
      <p class='visually-hidden' id={id}>{section.today}</p>
      {sectionWindow({ ...opened, hint: LIVE[section.slug].hint[touch ? 'touch' : 'point'] },
        <Stack shown={opened.at}>
          {{ default: () => plateSchemas.SOUNDINGS.map(({ slug }, index) =>
            (
              <div class={PARTS.layer()} key={index}>
                {LIVE[slug].view(opened.plates[slug].opener, index === opened.at, now => { hold(slug, now) })}
              </div>
            )) }}
        </Stack>)}
    </div>
  )
}

/**
 * How tall the window's frame stands of itself, read with its stretch to the
 * staff's height let go for the one measurement, which the page never paints.
 */
export function unstretched(framed: HTMLElement): number {
  framed.style.flex = 'none'
  const height      = framed.getBoundingClientRect().height
  framed.style.flex = ''
  return height
}
