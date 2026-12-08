import fs from 'node:fs'

import { parse }                from 'smol-toml'
import { describe, expect, it } from 'vitest'

import { CLOSING, VERSION }    from '../../../../docs/.vitepress/lib/shared/reproduce/script.ts'
import { publicDir, repoRoot } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

describe('the setup script’s session', () => {
  it('ends on the line the setup script echoes', () => {
    const script = fs.readFileSync(`${publicDir(import.meta.url)}/start`, 'utf8')
    expect(script).toContain(`echo '${CLOSING}'`)
  })

  it('shows the mise the repository sets as its oldest', () => {
    const config = parse(fs.readFileSync(`${repoRoot(import.meta.url)}/.mise/config.toml`, 'utf8'))
    expect(VERSION).toContain(`\r\n${String(config.min_version)} macos-arm64 `)
  })
})
