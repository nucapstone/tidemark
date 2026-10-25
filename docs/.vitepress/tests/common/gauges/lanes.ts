import { effectScope } from 'vue'

import { Reading } from '../../../theme/components/gauges/lanes/reading.ts'

/**
 * What the fetch's lanes show, built in a scope of its own as a component's
 * setup builds it, so its clock and its computed values run outside any
 * component.
 */
export const newReading = (): Reading => effectScope().run(() => new Reading())!
