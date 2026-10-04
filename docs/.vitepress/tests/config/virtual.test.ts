import { expect, it } from 'vitest'

import { virtualModules } from '../../lib/config/virtual.ts'

const { load, name, resolveId } = virtualModules({
  'virtual:served': () => 'export default 1'
}, 'tidemark-test')

it('serves a module under an id no file stands behind, which Vite marks with a null byte', () => {
  expect(resolveId('virtual:served')).toBe('\0virtual:served')
  expect(load('\0virtual:served')).toBe('export default 1')
  expect(name).toBe('tidemark-test')
})

it.each(['virtual:other', './served.ts', 'virtual:served'])(
  'leaves %s to the next loader where it serves nothing',
  id => {
    expect(load(id)).toBeUndefined()
  }
)

it('leaves an id it does not serve to the next resolver', () => {
  expect(resolveId('virtual:other')).toBeUndefined()
})
