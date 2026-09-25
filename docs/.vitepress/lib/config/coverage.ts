import fs   from 'node:fs'
import path from 'node:path'

interface Dressing {
  sheet : string
  title : string
}

/**
 * How Vitest's HTML report opens the title of every page it writes, ahead of
 * the file or directory the page covers.
 */
const OPENING = '<title>Code coverage report'

/**
 * Returns `page` with its title opening on `title` in place of the one Vitest
 * wrote, keeping the file or directory the title goes on to name.
 */
function retitled(page: string, title: string): string {
  if (!page.includes(OPENING)) {
    throw new Error(`a coverage page no longer opens its title on "${OPENING}"`)
  }
  return page.replace(OPENING, `<title>${title}`)
}

/**
 * The coverage report Vitest runs after its own HTML report, loading it from
 * this file's path. It titles every page of that report with `title` and
 * appends the stylesheet at `sheet` to `base.css`, the one sheet every page of
 * the report links, since the HTML report takes neither a title nor a
 * stylesheet of its own.
 */
export default class Themed {
  readonly dressing: Dressing

  constructor(dressing: Dressing) {
    this.dressing = dressing
  }

  execute({ dir }: { dir: string }): void {
    fs.appendFileSync(path.join(dir, 'base.css'), fs.readFileSync(this.dressing.sheet))
    for (const page of fs.globSync('**/*.html', { cwd: dir })) {
      const file = path.join(dir, page)
      fs.writeFileSync(file, retitled(fs.readFileSync(file, 'utf8'), this.dressing.title))
    }
  }
}
