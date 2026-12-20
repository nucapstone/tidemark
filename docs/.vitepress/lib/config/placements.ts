import type { PageData } from 'vitepress'

import { TABLES, tablesOn }        from '../shared/data/holdings.ts'
import { SANDBOX_PAGE }            from '../shared/sandbox/cabinet.ts'
import { FRONT_PAGE, STARTING }    from '../shared/site/constants.ts'
import type { Opening, Placement } from '../shared/site/content-schemas.ts'
import { docsDir }                 from '../shared/site/paths.ts'
import { sectionPage }             from '../shared/site/routes.ts'
import { clonedOf }                from './clone.ts'
import { creditedOf }              from './credits.ts'
import { readersOf }               from './kit.ts'

/**
 * The widgets the identity page sets, each over the region `docs:render`
 * writes under its name, so a region's tables and its widget share one name.
 */
export const IDENTITY = [
  'palette', 'roles', 'series', 'faces', 'emblems', 'title'
] as const satisfies readonly Opening[]
/**
 * Which drawings sit inside which sections of which page, matched on the
 * heading's own words, or over which region, matched on the name its markers
 * carry, so renaming a section or a region moves its drawing or fails the
 * suite. Two drawings in one section follow each other in the order listed,
 * and each page setting out a table ends on the plates opening their sections.
 */
const DRAWN: Readonly<Record<string, readonly Placement[]>> = {
  [sectionPage('background', 'talk')]    : [{ after: 'The Talk as of `2.0.0`', draw: 'talk' }],
  [sectionPage('identity', 'index')]     : IDENTITY.map(name => ({ draw: name, region: `identity-${name}` })),
  [sectionPage('identity', 'kit')]       : [{ defers: true, draw: 'kit', region: 'kit-sources' }],
  [sectionPage('methods', 'heights')]    : [
    { after: 'Reaching NAVD 88', draw: 'filter', of: 'heights' },
    { after: 'Reaching NAVD 88', draw: 'pass-climb' },
    { after: 'Reducing a Pass',  draw: 'pass'       }
  ],
  [sectionPage('methods', 'residuals')]  : [{ after: 'Pairing a Pass', draw: 'pairing' }],
  [sectionPage('methods', 'tuning')]     : [{ after: 'The Cheapest Setting Within Reach', draw: 'transfers' }],
  [sectionPage('studies', 'gauge')]      : [{ after: 'The Error Itself', draw: 'sound' }],
  [sectionPage('studies', 'height')]     : [{ after: 'The Error Itself', draw: 'wrong-height' }],
  [sectionPage('studies', 'satellite')]  : [{ after: 'The Error Itself', draw: 'swath' }],
  [sectionPage('studies', 'water')]      : [{ after: 'Its Measured Size', draw: 'tides' }],
  [sectionPage('reproduce', 'clone')]    : [{ after: 'The Bootstrap Steps', draw: 'install' }],
  [sectionPage('reproduce', 'commands')] : [{ after: 'Running a Subcommand', draw: 'command-line' }],
  [sectionPage('reproduce', 'index')]    : [{ after: STARTING, draw: 'walkthrough', wraps: true }],
  [SANDBOX_PAGE]                         : [{ after: 'The Cabinet', draw: 'sandbox' }],

  [sectionPage('data', 'index')]: [
    { draw: 'clone',   region: 'holdings' },
    { draw: 'keyed',   region: 'joins'    },
    { draw: 'credits', region: 'credits'  }
  ],

  [sectionPage('data', 'series')]: [
    { draw: 'flags', region: 'flags'                         },
    { after: 'The CO-OPS Throttle', draw: 'throttle'           },
    { after: 'The Ranges on Disk', draw: 'lanes', wraps: true }
  ],

  [sectionPage('data', 'swot')]: [
    { after: 'Finding the Window', draw: 'window' },
    { draw: 'passes-kept', region: 'products' },
    { draw: 'held', region: 'tables-passes' }
  ],

  [sectionPage('findings', 'offsets')]: [
    { after: 'Offsets and Spreads',        draw: 'filter'    },
    { after: 'Every Gauge’s Offset',       draw: 'residuals' },
    { after: 'One Gauge, Pass by Pass',    draw: 'traced'    },
    { after: 'Portland, Pass by Pass',     draw: 'portland-passes' },
    { after: 'From Ellipsoid to Residual', draw: 'telescope' },
    { after: 'One Pass Across the Gauges', draw: 'crossing'  },
    { after: 'The Spread of the Errors',   draw: 'spreads'   }
  ],

  [sectionPage('studies', 'errors')]: [
    { after: 'The Four Error Sources',      draw: 'four-sources', wraps: true },
    { after: 'Taking the Sources Together', draw: 'averaging'    }
  ],

  [sectionPage('data', 'stations')]: [
    { after: 'The Two Filters', draw: 'coast'     },
    { draw: 'offset',  region: 'offsets'        },
    { draw: 'catalog', region: 'tables-catalog' }
  ],

  [sectionPage('background', 'network')]: [
    { after: 'Distance and Survey',         draw: 'identity'                            },
    { after: 'Distance and Survey',         draw: 'cadence'                             },
    { after: 'Two Datums in Play',          draw: 'filter', of: 'datums'                },
    { after: 'Two Datums in Play',          draw: 'two-datums'                          },
    { after: 'The Height From Orbit',       draw: 'establish', rests: 'measurement_sum' },
    { after: 'The Height From Orbit',       draw: 'anchors'                             },
    { after: 'Two Readings of One Surface', draw: 'compared'                            }
  ],

  [sectionPage('findings', 'statistics')]: [
    { after: 'Statistics and Biases',         draw: 'filter'       },
    { draw: 'ridges', region: 'statistics-tabled' },
    { after: 'Screens and Uncertain Anchors', draw: 'spread-rings' },
    { after: 'The Large Target Biases',       draw: 'causes'       },
    { after: 'The Brook Against the Harbor',  draw: 'brook'        }
  ],

  [sectionPage('findings', 'coverage')]: [
    { after: 'Passes Over the Network', draw: 'filter', of: 'lanes' },
    { after: 'Pass Numbers per Gauge',  draw: 'pass-lanes'          },
    { after: 'Looks Held',              draw: 'cycle-slots'         },
    { after: 'The Fate of Each Look',   draw: 'looks-kept'          }
  ],

  [sectionPage('findings', 'jumps')]: [
    { after: 'Jumps at Known Changes',  draw: 'filter' },
    { after: 'The Jump at Each Change', draw: 'jumps'  }
  ],

  [sectionPage('findings', 'corrections')]: [
    { draw: 'corrections', region: 'corrections-table' }
  ],

  [sectionPage('findings', 'tides')]: [
    { draw: 'tide-check', region: 'tides-checked' },
    { draw: 'tide-short', region: 'tides-short' },
    { after: 'Reading Across a Gap', draw: 'tide-gaps' }
  ],

  [sectionPage('methods', 'graph')]: [
    { after: 'Declaring a Step',    draw: 'graph'    },
    { after: "Each Step's Key",     draw: 'recompute' },
    { after: 'Checking Each Table', draw: 'promises' }
  ],

  [sectionPage('methods', 'schedule')]: [
    { draw: 'calendar', region: 'schedule-looks'                       },
    { draw: 'ring',     region: 'schedule-sides', rests: 'network_map' },
    { draw: 'rail',     region: 'tables-schedule'                      },
    { after: 'One Pass Number Alone', draw: 'lattice'                       }
  ],

  [FRONT_PAGE]: [
    { after: 'The Network',     draw: 'cycle',           rests: 'network_cycle' },
    { after: 'First Soundings', draw: 'first-soundings'                         },
    { after: 'The Data',        draw: 'inputs',          wraps: true            },
    { after: 'The Team',        draw: 'team',            wraps: true            }
  ]
}

/**
 * Every page's drawings, each page setting out a table ending on the plate
 * opening each table's section, matched on the heading the section opens on
 * as the page writes it, a file's name in code.
 */
export const PLACED: Readonly<Record<string, readonly Placement[]>> = Object.fromEntries(
  [...new Set([...Object.keys(DRAWN), ...TABLES.map(table => table.page)])].map(page => [page, [
    ...DRAWN[page] ?? [],
    ...tablesOn(page).map(table => ({
      after : table.code ? `\`${table.title}\`` : table.title,
      draw  : 'plate',
      of    : table.anchor,
      opens : true
    }) as const)
  ]])
)

/**
 * What each drawing reads from the repository, under the drawing's own name,
 * which is also the frontmatter key a page placing it carries it under.
 */
export type Reads = Partial<Readonly<Record<Opening, unknown>>>

/**
 * Reads once what each drawing placed on a page reads from the repository,
 * meaning the commands and the tars the figure of a fresh clone shows, which
 * the walkthrough's replay unpacks too, the citation of every source the
 * Credits set out, each rendered as the site renders a page, and the modules
 * reading each piece of the kit.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   srcDir  : The folder the site's pages sit in.
 */
export async function readsOf(metaUrl: string, srcDir: string): Promise<Reads> {
  const clone = await clonedOf(metaUrl, srcDir)
  return {
    clone       : clone,
    credits     : await creditedOf(srcDir),
    kit         : await readersOf(docsDir(metaUrl)),
    walkthrough : clone
  }
}

/**
 * Gives a page what each drawing it places reads, set on its frontmatter
 * under the drawing's name, and leaves a page placing none of them as it was
 * written.
 *
 * Args:
 *   page  : The page VitePress is about to render.
 *   reads : What each drawing reads, under its name.
 */
export function withPlaced(
  page  : Pick<PageData, 'frontmatter' | 'relativePath'>,
  reads : Reads
): Partial<PageData> | undefined {
  const read = (PLACED[page.relativePath] ?? [])
    .filter(({ draw }) => Object.hasOwn(reads, draw))
    .map(({ draw }) => [draw, reads[draw]])
  return read.length === 0 ? undefined : { frontmatter: { ...page.frontmatter, ...Object.fromEntries(read) } }
}
