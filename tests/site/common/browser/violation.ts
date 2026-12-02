import path                         from 'node:path'
import { stripVTControlCharacters } from 'node:util'

import { SANDBOX_PAGE, SANDBOX_ROUTE } from '../../../../docs/.vitepress/lib/shared/sandbox/cabinet.ts'
import { PAGES_DIR }                   from '../../../../docs/.vitepress/lib/shared/site/constants.ts'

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
 * Forms the property of a workflow command that names the Markdown source of a
 * built `page`, which the not-found page lacks, where a page the sandbox builds
 * for one visual names the route file it is built from.
 */
function sourceOf(page: string): string {
  const source = page.replace(/\.html$/u, '.md')
  const lifted = source !== SANDBOX_PAGE && path.posix.dirname(source) === path.posix.dirname(SANDBOX_ROUTE)
  return page === '404.html' ? '' : `file=docs/${PAGES_DIR}/${lifted ? SANDBOX_ROUTE : source},`
}

/**
 * Formats a test on a built `page` under `scheme` that ended on `status` with no
 * violation to show, as a workflow command under GitHub Actions that names the
 * page's Markdown source, keeping the first line of `message`.
 */
export function failureLine(page: string, scheme: string, status: string, message = ''): string {
  const said = `${status} in the ${scheme} scheme: ${stripVTControlCharacters(message).split('\n', 1).join('')}`
  return process.env.GITHUB_ACTIONS ? `::error ${sourceOf(page)}title=${status}::${said}` : `${page} ${said}`
}

/**
 * Formats the axe `rule` a built `page` breaks under `scheme`, as a workflow
 * command under GitHub Actions that names the page's Markdown source, which the
 * not-found page lacks.
 */
export function violationLine(page: string, scheme: string, rule: Rule): string {
  const where = rule.nodes.map(node => node.target.join(' ')).join(', ')
  const said  = `${rule.help} in the ${scheme} scheme, at ${where}`
  return process.env.GITHUB_ACTIONS
       ? `::error ${sourceOf(page)}title=${rule.id}::${said}`
       : `${page} ${rule.id} (${rule.impact}): ${said}`
}
