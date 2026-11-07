import { Grip }  from '@tidemark/kit/controls'
import { type Ref } from 'vue'

import { inDrawing } from '../../../shared/drawn.tsx'
import { PER_MM } from './gap.tsx'
import { STEPS } from './swept.ts'

/**
 * The grip on the height on record, dragged up the piling off the sensor.
 */
export const recordGrip = (error: Ref<number>, sensor: () => number, drawing: Ref<SVGSVGElement | undefined>): Grip =>
  new Grip(error, {
    fromPointer : event => (sensor() - inDrawing(drawing.value, event)[1]) / PER_MM,
    label       : 'The sensor’s height on record, against where it truly stands',
    max         : STEPS[1],
    min         : 0,
    step        : 1,
    valueText   : value => `On record ${Math.round(value)} millimeters above the sensor`
  })
