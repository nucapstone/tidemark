import { RUNS }         from '../shared/data/clone.ts'
import type { Cloned } from '../shared/site/content-schemas.ts'
import { projectFacts } from '../shared/site/manifest.ts'
import { rendering }    from './rendering.ts'

/**
 * Renders the commands a reader runs for each kind of data and each service,
 * exactly as the site renders every code block, with its highlighting, its
 * label, and its copy button, beside the command that clones the repository
 * from the address `pyproject.toml` declares.
 *
 * Args:
 *   metaUrl : Where the configuration sits, from which the manifest is found.
 *   srcDir  : The folder the site's pages sit in.
 */
export const clonedOf = (metaUrl: string, srcDir: string): Promise<Cloned> => rendering(srcDir, async md => ({
  blocks : Object.fromEntries(await Promise.all([...RUNS].map(async ([key, runs]) =>
    [key, await md.renderAsync(`\`\`\`bash\n${runs.join('\n')}\n\`\`\`\n`)]))),
  clone  : `git clone ${projectFacts(metaUrl).repository}.git`
}))

