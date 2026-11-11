# Visual Identity

This file is the operational reference for *Tidemark*'s visual identity, holding the typography, the logo, the color palette, the label colors, the project marks (*🌊 / 🗺️ / 🔭 / ⚓ / 🪢*), the tagline, and the tone. Name styling sits in `.claude/rules/writing-style.md` → Name Styling since it governs daily writing, whereas the domain tag emojis live in `.github/labels.toml` and on the GitHub labels themselves, read with `gh label list --repo nucapstone/tidemark`. The file records every pick the identity exploration settled, so it is the whole record of the identity.

## Typography

| **Role** | **Face** | **Status** |
|---|---|---|
| Display and wordmark | Young Serif, picked over Gloock | Settled |
| Body | Literata, which shares Young Serif's large x-height and low contrast at text weight and carries optical sizes and a weight axis, so heading and paragraph read as one family, picked over Gelasio and Bitter | Settled |
| Code | JetBrains Mono | Settled |
| Formulas and the letters *h*, *d*, and *z* | KaTeX's math italic, `KaTeX_Math`, which `MATH` in `lib/shared/identity/faces.ts` names, for every formula and for each length's letter in a drawing, among words, and in the sum, each letter in its length's color, with Georgia behind it where the committed drawings show on GitHub | Settled |

## Logo

The mark is a lowercase serif m whose three stems end in wave crests, supplied by the user as a traced monogram and kept in the package as its cut outline, `src/tidemark/site/identity/drawings/monogram.svg`. The title stands it above the water as the section cards do, on a fine horizon along the foot of its letters above the short dashes its light breaks into, whereas the logo, the touch icon, and the favicon each set it alone, its own ink centered in its box. Every mark is drawn as outlined paths that depend on no font the reader's machine holds.

| **Asset** | **Path** | **What It Is** |
|---|---|---|
| The logo | `docs/assets/logo.svg` | The monogram alone in Toronto, 96 units tall and centered in a 260 by 144 box, which the navigation bar sets at its logo height |
| The touch icon | `docs/assets/touch.svg` | The monogram in Cararra centered on a 180-unit square of Toronto with no corner of its own, since a phone rounds it, which the build rasterizes to `apple-touch-icon.png` |
| The favicon | `docs/public/favicon.svg` | The monogram alone centered in a 32-unit square, in Toronto, and in Toronto Pale under a dark color scheme |
| The title | `docs/assets/title.svg` | *Tidemark* set in Young Serif with the monogram standing in for the m on its horizon along the letters' foot above its dashes, the mark, the horizon, and the streaks in Toronto, the glints in Toronto Pale, and the letters in Toronto Haze, the left half of the mark drawn beneath the e and the right half over the a |
| The badge glyphs | `docs/assets/badges/python.svg`, `coverage.svg`, `docs.svg` | Small dark-gray logo boxes, each a 32×28 SVG holding a brand-faithful glyph |

- `tidemark.site.identity.marks` declares the horizon and the dashes once as `Water`, which the title and the section cards read, each keeping the rows its `Cut` holds at the size it is shown at, and `docs:render` writes every mark, so `RenderCheck` fails a mark edited by hand and `EmblemCheck` holds each file to the fills its `Emblem` entry names
- The section cards set `docs/.vitepress/lib/rendered/risen.svg`, the monogram, its horizon, and every row of its dashes drawn in the title's units, as the one water beneath their halo, the base card sets the title in its own tones, and the team's disk stamps `docs/.vitepress/lib/rendered/stamp.svg`, the name with the monogram alone, in its two
- The title scales the mark to the height of the face's own m and stands its stems where the face sets that m's stems against the e and the a, by the rule `Wordmark` declares and `Title.measured` reads back, cutting a glyph's box into `bands` columns and keeping each column whose ink covers at least `fill` of its height
- The mark is split at the middle of its stem span, each half reaching past the split by 2% of the mark's height, and the left half is drawn beneath the e and the right half over the a
- The title carries no tagline and no lockup pairs the two, so a page that shows the tagline sets it as text beneath the title
- The README pairs each badge glyph inline with a logo-less shields.io `for-the-badge` pill in the primary color, so the visual logo half stays brand-correct while shields.io renders the text

## Color Palette

The lead color is **Toronto**, a deep periwinkle blue, and the secondary is **Cashmere** because it reads as dry sand against the blue. Every name but October's is the one the existing palette uses for that hex, whereas October, the one hue added since, takes its name from [color-name-list](https://www.npmjs.com/package/color-name-list), and two of the neutrals are GMRI's own dark gray and warm white.

| **Token** | **Hex** | **Name** | **Role** |
|---|---|---|---|
| `primary` | `#5069ad` | Toronto | Lead brand color. Wordmark, links, primary buttons, badges, project marks |
| `secondary` | `#e3c3a3` | Cashmere | The sand and the second brand color. Callouts, rules, fills, pills, and washes on either ground, and text on the dark ground only, because a Cashmere word on Cararra sits at 1.48:1 and is hard to read |
| `success` | `#8cc5a3` | Celadon | Cool complement, success state, tip callouts, the `🏝️ site` label |
| `cool` | `#7db3e0` | Chambray | Cool accent, the `🛟 gauges` label, a second series color |
| `violet` | `#8a80cb` | Ube | Below the primary, the `🐟 classroom` label, a figure series |
| `teal` | `#4b8488` | Seacaller | GMRI's `#057871` kept in the deep register, the `⛴️ pipeline` label, a figure series, picked over Monte Carlo `#7ecfc0` because the two pastels read as one beside Celadon |
| `pink` | `#c08597` | Heath | The shell's pink, the `🐚 docs` label, and the seventh chart series |
| `warning` | `#e8c840` | Eureka | Warning state |
| `critical` | `#e8876f` | Apricot | Critical state |
| `seasonal` | `#c67533` | October | The jack-o'-lanterns floating on the front page's strip through October, the warmth of the gauge study's figures, and the southbound passes on the findings figures, named from [color-name-list](https://www.npmjs.com/package/color-name-list) |

| **Token** | **Hex** | **Name** | **Role** |
|---|---|---|---|
| `ground` | `#f2f1ee` | Cararra | The light ground, and the light text on the dark ground |
| `muted` | `#999999` | Mid Gray | A mark on the dark ground, the `🌐 geodesy` label, and the base of the lift quiet text takes there |
| `grid` | `#535353` | Emperor | Grid lines on figures and quiet text on the light ground, GMRI's dark gray |
| `dark` | `#1a1a1a` | Near Black | The dark ground on the site and on figures, and body text on the light ground |

Cararra and Emperor are the two GMRI grays kept, the mid gray and the near black are plain hexes with no palette name, and Aqua Pearl and Orient are removed entirely, so no hue sits in reserve, and October, the one seasonal hue, sets the front page's strip only in October, while figures read it in every month.

### Brand Ramp

The ramp is derived from Toronto so the brand stays a single hue across both modes, each ramp step a `color-mix` in the oklch space. `Palette.shipped()` in `tidemark.site.identity.schemas` declares each ramp step as its color beside its share and its direction, the site reads the colors from the file `docs:render` writes out of that declaration, and the site's suite holds each color to its mix, so the table below defines the colors and is never pasted into a stylesheet, because the build's CSS minifier folds a literal mix toward black into a different color than a browser computes:

| **Slot** | **Mix** |
|---|---|
| Toronto Night | `color-mix(in oklch, #5069ad, black 45%)` |
| Toronto Deep | `color-mix(in oklch, #5069ad, black 22%)` |
| Toronto | `#5069ad` |
| Toronto Mid | `color-mix(in oklch, #5069ad, white 27%)` |
| Toronto Pale | `color-mix(in oklch, #5069ad, white 45%)` |

Toronto is the brand color under both schemes, so the wordmark, buttons, badges, rules, and every other fill keep the same hex on Cararra and on the near black rather than swapping to a paler ramp step. The favicon is the exception, since it sits on the browser's tab rather than on the site's ground, so it takes Toronto Pale under a dark color scheme, where Toronto would fall below the 3:1 a mark takes. Body-size text is the one refinement, held to the **4.5:1** contrast that WCAG asks of text, where a fill needs only 3:1:

| **Text** | **On Cararra** | **On Near Black** |
|---|---|---|
| Toronto Deep `#37497b` | 7.74 | 1.99 |
| Toronto `#5069ad` | 4.69 | 3.29 |
| Toronto Mid `#7c91c4` | 2.77 | 5.56 |
| Toronto Pale `#9babd3` | 2.03 | 7.59 |

A link therefore reads Toronto on the light ground with Deep as its hover, and Mid on the dark ground with Pale as its hover, which the site's suite holds in `docs/.vitepress/tests/shared/identity/palette.test.ts`. This pairing refines the earlier one, which read Toronto as the link under both schemes with Mid as the light hover. The author names on the team's benchmark disk are the exception, in that they rest in the page's ink, as the partner names on the disks beside it do, and take the hover hue of a linked partner's name under the pointer or the keyboard, where that partner's name takes it under the pointer alone. Every ground a page sets text on is declared in `palette.json` beside the ramp (*`ground-lift` for the light scheme's raised surfaces, `dark-lift` and `dark-sink` for the dark scheme's*), so the same suite holds a link at the ratio on each of them. Toronto Mid, with its OKLab chroma halved, which resolves to `#8792ac` and is declared as the `toronto-haze` ramp step, is the fill of the title's letters. The site wires the default theme's brand variables to this ramp.

### Roles

`Roles` on `Palette.shipped()` in `tidemark.site.identity.schemas` declares the palette color each role takes under each scheme, meaning the page, its raised, sunken, and elevated surfaces, body text, quiet text, a link and the color it takes under the pointer, the hue every part of a citation is drawn in, the rule, the sheer surface the front page's widgets lay over the water, the link's thin tint behind a tip or a badge, and each hue's `shown` and `text` ramp steps. The site's tokens, the drawings, the charts, and both coverage reports read that one record rather than each pairing a light color with a dark one, and `Palette.properties` writes each role through `light-dark()`, which `docs:render` writes onto the site's root in `docs/kit/styles/values.css` beside every other declared value, where `light-dark()` picks by the `color-scheme` VitePress sets beside its dark class. Body text takes the near black on Cararra and quiet text takes Emperor there, both held with every other text role to the 4.5:1 WCAG asks of words on every ground a page sets them on, save the link on the sheer surface, which takes the `deep` role there, whereas a `shown` step reads as a mark at 3:1. Each role's type declares which it is, a `Ground` a page sets words and marks on, a `Text` role for words, or a `Mark` role for a `shown` step, and `Palette.contrasts` holds the two ratios, so the site's suites read the kinds and the ratios from `palette.json` rather than listing either again. The findings figures draw each way the satellite flew in a middle tone on the light scheme and a bright one on the dark, northbound in `celadon-mid` and then Celadon, southbound in October and then `october-lift`, since Toronto beside Ube or Cashmere read as too close to tell the two headings apart. Celadon, Apricot, and Cashmere each carry a `deep` step for the words their marks label on the light ground, and the mid gray carries a `lift` step for quiet text on the dark one. A length's letter takes its color's `text` step wherever words set it. On the light ground that is the `deep` step for Apricot and Celadon and the `ink` step for Ube, whose `text` and `shown` steps are one color, and on the dark ground it is each color's `shown` step.

### Label Colors

Every label takes its hex from the palette, whether a hue, a neutral, a ramp step, or one of the label-only hues `Palette.labels` declares under the name it already carries, and two rules decide which label gets which:

- The labels are ranked by how often the tracker is expected to carry them, so the strongest hues sit on the busiest labels, and the rank is the order of importance of the colors themselves
- Within that order each hue is matched to the colors inside the label's own emoji, so a pill reads as one object rather than an emoji on a random field

| **Rank** | **Label** | **Hex** | **Name** | **Why the Hue** |
|---|---|---|---|---|
| 1 | `🛰️ swot` | `#5069ad` | Toronto | The primary on the most-used label, the satellite's blue panels |
| 2 | `🛟 gauges` | `#7db3e0` | Chambray | The light blue the ring floats on |
| 3 | `🧭 model` | `#e3c3a3` | Cashmere | The compass that fixes a position, in the secondary on the headline work |
| 4 | `🌗 analysis` | `#e8c840` | Eureka | The moon's yellow |
| 5 | `🌐 geodesy` | `#999999` | Mid Gray | The globe's wireframe gray, the palette's muted gray, kept when the anchor moved to the gate |
| 6 | `⛴️ pipeline` | `#4b8488` | Seacaller | The deep teal the ferry crosses |
| 7 | `🐚 docs` | `#c08597` | Heath | The shell's pink, which the chart series also takes as its seventh hue |
| 8 | `🏝️ site` | `#8cc5a3` | Celadon | The palm's green |
| 9 | `⛵ tooling` | `#e6e6ff` | Titan White | The white sail, a label-only hue |
| 10 | `🐟 classroom` | `#8a80cb` | Ube | The violet of a fish underwater |
| 11 | `🦞 bug` | `#e8876f` | Apricot | The lobster's red, the critical state |
| 12 | `✨ discovery` | `#233112` | Darkest Forest | The forest night behind the sparkles, a label-only hue whose text in GitHub's dark theme stays clear of every other label's |

🌊 anchors the project marks and is never a label. The registry at `.github/labels.toml` is the source of truth for the live set, and `.claude/docs/taxonomy.md` → Labels carries the naming rules a new label follows.

### Categorical-Viz Order

`series` on `Palette.shipped()` in `tidemark.site.identity.schemas` declares the order bar charts, gauge series, and map layers take their colors in. The sequence opens on the primary and the secondary and closes on Heath, the docs label's pink, which gives the seventh section of the site its card, and the state colors (*Eureka, Apricot*) are excluded from it.

### The Terminal

`Terminal.shipped()` in `tidemark.site.identity.schemas` declares the style each part of what a `tidemark` command prints takes, which both consoles the app builds read as one Rich theme, and `tidemark.site.identity.terminal` draws every line a command prints in it. Words keep the terminal's own ink but for two kinds:

- A status word, right-aligned in a gutter nine cells wide, is bold in the color of its kind, which is Toronto for a step under way, Seacaller for a finished one, the muted ink for one that found nothing new, Ube for the `Read` and `Next` lines, the cashmere ink for a notice, and the apricot ink for a failure, whose line carries a stripe in that color in the mark slot beside the word, as a notice's does
- A ledger's column names are bold Toronto over a rule in the muted ink

The bar a step draws is water rising in a channel of 30 cells, where a swell rolling toward the front meets a weaker backwash sliding back from it, and the water shallows from Toronto to Seacaller toward its leading edge, lightens on a crest, deepens in a trough, and foams at the top of a crest, over a bed in the dimmed muted ink. A step with nothing to count, such as a SWOT fetch for a file that already holds every pass, draws no bar. Rich's prompt prints in the terminal's own ink, its choices and its default included. The bar redraws 20 times a second on an interactive terminal alone, and Rich's elapsed column beside it prints the time a step has run in the terminal's own ink. Where a terminal is too narrow for the whole row, the count's slot narrows to the count and the water gives up the cells still lacking, so the step's word, its count, and its time stay whole on one row, and the heading a command closes on narrows the same way, its folder folding onto a second line while the time taken stays whole at the same edge. While the bar draws, the newest six log lines show beneath it in loguru's own colors, each line the command's worker processes log among them, and once it clears, every line it held prints in order on the error console. A log line printed while no bar draws carries its colors only where the error console writes colors, so a pipe, `TERM=dumb`, and `NO_COLOR` read it plain.

On a terminal 60 columns wide or wider, a ledger keeps each name and each count whole on one line. Where a terminal is too narrow for a row, the words of its later columns wrap at their spaces, and a ledger printed a row at a time, as `tidemark fetch gauges` prints one row as each gauge lands, sets a name too long for its first column whole on a line of its own above the row.

## Declared Values

Beside the palette, `Values.shipped()` in `tidemark.site.identity.values` declares every other value the site reads, meaning the type sizes, the spacing steps, the radii, the stroke weights, and the leadings, the surfaces a frame and a raised card draw, the glide with every duration and pause, the size KaTeX sets a formula at and each type size that shrinks with its box, and the shape language's dashes and tints, the weight each mark a drawing draws is stroked at, `grown`, how much a reached gauge grows, `half`, how much of the water a half swath covers, and the `scale-*` and `z-*` steps a widget enlarges and stacks along. Each step of a scale is named for the value it holds, so a utility reads as the size it sets (*`text-27`, `gap-12`, `stroke-1.75`*), and `docs:render` writes every value as a `--tm-*` custom property beside the theme Tailwind builds its utilities from. A literal a legacy sheet still carries stays under the Stylelint baseline until the widget around it moves onto utilities, whereas `site:lint` refuses a new one in a sheet, a shorthand's parts among them, `site:proof` refuses one in the built stylesheet or a style a page sets, and the site's suite refuses one in a sheet a module writes or a committed drawing.

## Project Marks

Each project mark anchors one section of a PR body, and the wave and the anchor also mark every workflow and the gate it ends on.

| **Mark** | **Anchors** |
|---|---|
| 🌊 wave, the primary | The PR body's Quick Summary section and every workflow name |
| 🗺️ chart, the secondary | The Key Changes section |
| 🔭 telescope, the tertiary | The Implementation Notes section |
| ⚓ anchor | The Files to Review section and the `⚓ All Clear` gate every workflow ends on |
| 🪢 knot | The Related Issues section |

## Tagline and Byline

| **Surface** | **Text** |
|---|---|
| Tagline, settled | *Satellite altimetry against Maine's tide gauges.* |
| Byline, the repository description on GitHub | *Tests whether SWOT satellite altimetry can set a coastal tide gauge's elevation without a field survey, against Maine's gauge network.* |
| Topics | The keywords `[project]` in `pyproject.toml` declares, which `mise run gha:sync:rulesets` sends as the repository's topics |

## Tone

A field scientist's notebook typeset with care, plain about what the data show, precise about datums and instruments, and quiet about everything else.

## The Tide Recorder

Every schematic drawing the site carries is in one style, named for the instrument a tide gauge used to be, a pen resting on a drum of paper. A drawing states an idea the prose cannot, and it is never data.

### The Style Itself

| **Element** | **What It Means** |
|---|---|
| A dashed datum | *The zero every height is measured from, dashed because it is a reference surface rather than anything in the water or the ground* |
| A ticked ladder stood on end as a tide staff | *The one honest axis on a drawing of a coast, since a section has no time in it* |
| One heavy continuous trace | *The water's own surface, which is the only thing on a strip that never stops moving* |
| A pair of pale wedges either side of a dotted track | *One satellite pass, where the wedges are the swaths it reads and the track is the altimeter covering the gap between them* |
| A pale leg standing on the datum under a filled pin | *A reading a pass left at that place, held at the height it measured, where the pin marks where the pass met the water* |
| A pair of beads running out along the surface both ways | *A reading being taken, which the water carries away from the place rather than a mark appearing on it* |
| A cone fading out into the water | *What the gauge reads down through, drawn with no end a reader could mistake for a measurement* |
| A dotted line with arrowheads, ruled beside the drawing | *A length called out rather than measured where it stands, which is how the pair at the gauge reads* |
| A solid dimension line with arrowheads | *A length that is measured, which the sensor’s height is at an anchor, where an agency has already established it* |
| The same line dashed | *The unknown, which on this project is the sensor’s height wherever no agency or survey has established it* |
| A pale band about the top of a solid sensor’s height | *The band a survey is designed to hold that height inside, drawn at a schematic height rather than a measured one* |
| A pale triangle over a dotted line | *A surveyed benchmark, which marks what the stakeholder supplies by hand* |
| An open numbered disc on its own paper, with a leader | *A number the page’s own list explains, never a label the drawing carries* |

### Rules the Drawings Keep

- A drawing claims no result the pages disclaim, so nothing converges on an answer while `background/network.md` still says that nothing on the site claims one
- No sentence sits inside a drawing, because a pass stroke crosses any label and no word survives a phone. A caption in HTML or the page’s own numbered list carries the words, and a legend swatch is the mark itself drawn at swatch size rather than a shape built again in CSS
- Color carries one meaning each, in that the water's trace is Toronto Deep on the light scheme and Toronto Mid on the dark, the water's height above the datum is Apricot, the gauge and the distance it reads down to the water are both Celadon, the sensor’s height the two add up to is Ube, whether or not anyone has established it, the datum and the shore are Cashmere, the moment a reading is taken is Seacaller, and everything built by hand is the grid gray on the light scheme and the light ground on the dark
- An informative mark clears the 3:1 non-text ratio on both grounds and on the sheer surface over the water's lines, which is why the light scheme takes `apricot-ink`, `cashmere-ink`, `celadon-ink`, `muted-ink`, and `ube-ink` rather than the hues themselves, and the dark scheme takes `seacaller-lift` and `ube-lift`. `tests/shared/drawing/paint.test.ts` holds each one, and Toronto itself fails it on the dark plate at **2.97**, which is why the water keeps Toronto Mid there
- No mark carries an opacity below one where a reader has to see it, since opacity is how a stroke quietly falls under the ratio
- A widget may dim its other entries below an opacity of one while a reader reaches one of them, as the strip's key and the team's coins do, because an entry set back is not the mark the reader is reading at that moment

### Building a Drawing

The modules under `docs/.vitepress/lib/shared/` hold what the site computes apart from the components that put it on a page, meaning every drawing’s markup, its geometry and tuning, and the models and clocks that move it, whether one component reads a module or many. They divide by concern, and a new drawing adds no new machinery:

| **Module** | **Holds** |
|---|---|
| `svg.ts` | The primitives, where `el` rounds every number it writes to a tenth and escapes every attribute, so a drawing is well formed and byte stable wherever it is built, and `drawnIn` reads a mark's file with the sheet that colors it left behind, for the benchmark disk and the preview cards to set inline |
| `schemas.ts`, `strip-schemas.ts`, `front-schemas.ts`, `network-schemas.ts`, `analysis-schemas.ts`, `identity-schemas.ts` | Every drawing’s tuning as a typed record the function drawing it receives, where the first file holds what several drawings read, meaning the plate, the coast, the gauge, the chain, and the map, and each family of drawings keeps its own in a file of its own, meaning the strip’s sea, its layout, and its timing in the second, the front page’s thumbnail crops, benchmark disk, staff, rising water, and the contours of its backdrop in the third, the cadence and the chain at an anchor and beside a survey in the fourth, and the analysis graph’s layout in the fifth |
| `paint.ts` | Every mark’s paint as one object beside the palette color each scheme gives each slot, from which the one rule set reading the slots as `--tr-` custom properties is built, so the site’s sheet and a committed file’s own sheet differ only in how they fill the slots, and a misspelled mark fails to compile. It also names the slot each length of `h + d = z` takes, whose color’s `text` ramp step `letters.ts` gives that length’s letter wherever words write it, and lays a drawing on its paper under the one root, whether a page carries it or a committed file does |
| `recorder.ts` | The plate every drawing sits on and the geometry the records derive, meaning where the passes stand, the water’s surface at a moment, one run of a still drawing’s water, the shore, and the staff |
| `tide.ts` | The First Soundings tide staff as the page lays it out, meaning a graduation every half line of a section’s question up from the datum, each section’s own graduation along its top edge, and the water rising behind it on its spring |
| `marks.ts` | The marks the drawings share, meaning the satellite, the gauge on its pier, the cone it reads down through, the swaths, a dimension line, a numbered disc, and the swatches the strip’s key, the anchor panels, the inputs, and the cadence draw from them |
| `drawings.ts` | The coast in section, the frame cut from it for each error, and the measurement chain, each a short arrangement of those marks handed to `paint.ts` as a `Drawing` record of its box, its label, and its marks, where the chain’s record says which lengths it carries and whether each is measured, so the same drawing stands at a gauge nobody has surveyed, at an anchor, and beside a survey |
| `sketches.ts`, `badge.ts`, `disk.ts`, `blank.ts`, `stage.ts` | The thumbnails the front page’s First Soundings cuts from the drawings its sections open on, the team’s badge, which nests the wordmark from `docs/.vitepress/lib/rendered/stamp.svg`, the name with the monogram alone, and lays the two columns of names the section brings each side's coins out from, each party’s coin face up with its drawing and a teammate’s coin turned over to the marks of their profiles, all struck on the rim `blank.ts` sets out, and where `stage.ts` stands each part in each of the section’s states |
| `strip.ts`, `hero.ts` | The splash strip, where `strip.ts` computes the frame at any moment and names the entries of its key, and `hero.ts` writes the resting frame the page is served with, gathering the marks each entry names in a group of their own |
| `frames.ts` | The browser’s clock the moving drawings run on, meaning `ticking`, which hands each frame its seconds and its own time through one callback it makes once, counts a frame the browser held back as the strip’s `stall` at most, counts a frame up to an eighth of the spacing early as on time where a rate caps it, and which the strip, the reading order’s water, the orbit, and the talks’ frame loop each run on, and `driving`, which advances the strip on it |
| `coast.ts`, `pins.ts`, `stations.ts` | The gauge map, projected through d3-geo, with the gauges at one place gathered under one pin, whose mark and key glyph `pins.ts` draws without the coastline |
| `analysis.ts` and the modules beside it | The analysis graph, laid out, routed, and drawn from the steps `graph.json` lists |
| `contours.ts` | The backdrop’s moving contour lines |
| `orbit.ts`, `circuit.ts`, `orbit-schemas.ts` | The orbit the page at a missing address draws, whose bands, swaths, and ground track are each a circle round the one middle of a square drawn at its own size, a swath being that circle dashed in degrees, beside a station for each section, the 404 set by the ink its record holds rather than by its type, and a dashed mark for this address beneath it, where the miss draws in. `circuit.ts` computes the craft’s flight round it as a frame the page paints, with the bearings, the rest, and the reading the drawing places its stations by, and `tuning.ts` holds the tuning both read |

- A coordinate follows from a record rather than being typed in, so the passes space themselves from their count and each error’s frame is a window fitted around that source’s own marks at the one shape every frame shares
- A dimension whose exact value changes nothing a reader sees takes a round number, since a figure such as 17.3 in a record reads as measured when it was only chosen
- A drawing the theme renders carries its marks inline, where the theme paints them and the site’s dark class reaches them, which is what the splash, the gauge map, and the analysis graph each do. Every drawing a page names as a Markdown image reaches the reader the same way, through the rule that swaps that image for the marks themselves, and is also a committed file under `docs/pages/figures/`, written by `mise draw` and pinned by a snapshot, because the page stays bare Markdown that has to read the same on GitHub
- A mark filled from a gradient takes that fill as an attribute beside the mark rather than from the rule set, and `svg.scoped` gives a drawing’s ids and every reference to them a suffix of its own, so two drawings on one page each fill from their own gradient, since a reference reaches the first element on the page carrying its id
- A committed file still paints its own paper and its own rules for both schemes, because a browser reads an SVG inside an `<img>` element as a document of its own, which takes the desktop’s color setting rather than the `dark` class the site sets, and WebKit ignores the site’s own toggle for one

## Settled Decisions

- The repository's `docs/` stays plain Markdown written to publish as-is, which VitePress renders into the Pages site through the `site:build` task, and the palette above reaches the default theme through `docs/.vitepress/theme/styles/doc/tokens.css`, per `.claude/docs/docs-site.md` → The Theme
- The tagline is settled, and the glyph treatment and the standalone mark are settled by the monogram. The site loads the faces through their Fontsource packages, which `Faces` in `tidemark.site.identity.values` names beside the entries `docs/.vitepress/lib/shared/identity/faces.ts` imports, and **[Identity](https://tidemark.fyi/identity/)** records the wordmark's construction
- The sand settled as Cashmere `#e3c3a3`, picked over Whiskey and its other neighbors, and the user then named it the secondary, so its token is `secondary` and Celadon's is `success`, with the README carrying no tagline beneath the title by the same decision
- Celadon and Monte Carlo read as too close for the user, sitting 4 apart in OKLab, so Monte Carlo gave way to Seacaller `#4b8488`, which is Monte Carlo taken 28% toward black and 20° toward cyan and named Seacaller, one word at the user's ask, for the nearest entry in the color.pizza list, Sea Caller `#45868b` at a distance of 1.25, once the Name That Color match Smalt Blue read as flat, putting the pair 21 apart with Celadon untouched
- Heath `#c08597`, the `🐚 docs` label's pink, joined the chart series as its seventh hue, picked by the user over Moss `#88a36a` and Mulberry `#965971`. It reads at 5.84:1 on Near Black and sits 11.9 apart in OKLab, scaled by 100, from its nearest series hue, Ube, where the six before it sit at least 11.1 apart, and its nearest series hue sits 9.3, 5.3, and 12.2 apart under the deutan, protan, and tritan simulations of Machado, Oliveira, and Fernandes (2009), against the six's own closest pairs at 7.3, 2.6, and 4.7
- The marks settled as take 5P on the Tidemark board, the title standing the monogram on a fine horizon along the foot of its letters and the section cards on their own horizon, both above the cards' one water of short dashes receding to the horizon, the logo, the touch icon, and the favicon each drawing the monogram alone, its ink centered in its box, and the team's disk stamping the name with the monogram alone
- The label set settled after two adversarial reviews and the user's notes, and its colors follow the order in Label Colors above, with `🧭 model` added later for the estimator work in Cashmere, `✨ discovery` added later still in Darkest Forest for work that ends in a finding, and `🌗 analysis` narrowed to the matchup, the error budget, and the figures
- The marks settled with the user keeping the first draft except the shark on `🦈 Audit`, the mask on `🤿 Suite` and the testing header, the full moon on the releasing header, and the gate renamed `⚓ All Clear` in the workflow, the ruleset context, and every doc
- The terminal look settled on the user's picks over the board's rounds, meaning the wave bar with the swell and backwash motion, its water shallowing toward the front, lit by its height, and foaming at its crests, the time a step has run beside it, a bar that clears once its step ends, a ledger whose columns are named once over a rule so a count stands with no unit word, `Read` and `Next` lines closing each ledger, status words right-aligned in the gutter in a color for each kind, the time the command took on the ledger's heading, and column names in Toronto
- The log lines a command writes settled with the user picking the bar on top and the log lines beneath it, the bar drawn from the command's first moment under `Building` so no line lands above it, each library's warning among the lines beneath it, the warnings and records of each worker process a command opens among them too, a wave that gives up cells on a narrow terminal, and every line wrapping in full rather than cut to one row
- The ledgers settled with the user picking names kept whole on a terminal as narrow as 60 columns, so no name folds mid-word and the words of the later columns wrap at their spaces
- The site rows' marks settled with the user picking the boatbuilder's saw on `🪚 Build`, the sponge on `🧽 Lint`, the signal flag on `🚩 Types`, the goggles on `🥽 Vitest` beside the mask on `🤿 Suite`, the bailer on `🪣 Cruft`, and the anchor chain on `⛓️ Links` ahead of `⚓ All Clear`, after a first set of reef animals read as too tropical and a second set of general programming glyphs read as unrelated to the rows' names, and the backpack of `🎒 Setting Up` went to the Kit jobs of `🌊 Warm` alongside them, since each installs the toolchain, and the size row settled on the ballast stone of `🪨 Ballast`, the row named for the weight a hull carries, after a pair of scales read as unrelated to the rows beside it

## The Identity Page

**[Identity](https://tidemark.fyi/identity/)** (`docs/pages/identity/index.md`) sets the palette out for a reader making a slide, a poster, or a figure outside the repository, where `docs:render` writes each table of colors, roles, the series, and the marks from `Palette.shipped()`, the faces from `Faces`, and the title's measurements from `Title.measured()`. The hues only a label wears stay under `Palette.labels`, which `Palette.declared` leaves out, so neither the page nor the widgets show them. Among the checks `repo:audit` runs from `tidemark.tooling.repo`, `LabelCheck` holds every label color to `Palette.wearable`, the palette's colors beside those label hues, and `EmblemCheck` holds the hexes in each mark to the colors `Palette.emblems` names for it, so a label hue, the title's letter color, and a fill cannot move away from the palette unseen.
