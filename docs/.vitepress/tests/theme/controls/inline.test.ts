// @vitest-environment happy-dom
import { mount }                from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h }                    from 'vue'

import { inline } from '../../../theme/controls/inline.ts'

describe('a line set inline', () => {
  it('sets each run its backticks mark as code beside the prose around it', () => {
    const line = mount({ render: () => h('p', inline('Run with `--refresh` again')) })
    expect([line.html(), line.find('code').text()])
      .toStrictEqual(['<p>Run with <code>--refresh</code> again</p>', '--refresh'])
  })
})
