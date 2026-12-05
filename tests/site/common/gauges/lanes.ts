import { Reading } from '../../../../docs/.vitepress/theme/components/gauges/lanes/reading.ts'
import { scoped }  from '../harness/mounting.ts'

/**
 * What the fetch's lanes show, built in a scope of its own as a component's
 * setup builds it, so its clock and its computed values run outside any
 * component until the test ends.
 */
export const newReading = (): Reading => scoped(() => new Reading())
