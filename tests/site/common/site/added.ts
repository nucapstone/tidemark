import { Previews }   from '../../../../docs/.vitepress/lib/config/head.ts'
import { liftedData } from '../../../../docs/.vitepress/lib/config/sandbox.ts'
import { Cards }      from '../../../../docs/.vitepress/lib/shared/preview/cards.ts'
import { pagesDir }   from '../../../../docs/.vitepress/lib/shared/site/paths.ts'
import { KIT }        from '../preview/preview.ts'
import { built }      from '../sandbox/built.ts'
import { SIDEBAR }    from './sidebar.ts'

/**
 * The transform the configuration hands VitePress, beside the plugin serving
 * what it adds to each page holding a visual the sandbox lists and the plugin
 * serving the dev server each card and the replay, built once from the site's
 * own pages for every suite reading them.
 */
export const { placed, served, transform } = await liftedData(
  import.meta.url,
  pagesDir(import.meta.url),
  SIDEBAR,
  built.visuals,
  new Previews(new Cards('', KIT))
)
