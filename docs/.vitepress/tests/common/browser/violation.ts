import { PAGES_DIR } from '../../../lib/shared/site/constants.ts'

interface Rule {
  help    : string
  id      : string
  impact? : string | null
  nodes   : { target: unknown[] }[]
}

/**
 * The type a test records a violation's annotation under, which the reporter
 * reads back.
 */
export const ANNOTATION = 'axe'

/**
 * Formats the axe `rule` a built `page` breaks under `scheme`, as a workflow
 * command under GitHub Actions that names the page's Markdown source, which the
 * not-found page lacks.
 */
export function violationLine(page: string, scheme: string, rule: Rule): string {
  const where  = rule.nodes.map(node => node.target.join(' ')).join(', ')
  const said   = `${rule.help} in the ${scheme} scheme, at ${where}`
  const source = page === '404.html' ? '' : `file=docs/${PAGES_DIR}/${page.replace(/\.html$/u, '.md')},`
  return process.env.GITHUB_ACTIONS
       ? `::error ${source}title=${rule.id}::${said}`
       : `${page} ${rule.id} (${rule.impact}): ${said}`
}
