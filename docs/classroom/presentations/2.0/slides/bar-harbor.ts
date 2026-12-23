/**
 * Bar Harbor's record as slide 7 draws it: each pass's residual, SWOT minus
 * the gauge in centimeters, on the days since the first pass, beside the
 * median and the median absolute deviation the record reduces to.
 */

import { ANCHORS } from './yardstick-data.ts'

/**
 * One pass's residual: the day it flew, the residual, and whether the gauge's
 * check leaves it out.
 */
export interface Residual {
  cm: number
  day: number
  left: boolean
}

/**
 * Bar Harbor among the anchors, whose residuals are the passes the record keeps.
 */
const BAR_HARBOR = ANCHORS.find(anchor => anchor.gauge.station === 'NWLON_8413320')!

/**
 * The record's median residual, which is the gauge's offset, and the median
 * absolute deviation about it, which is its spread, in centimeters.
 */
export const OFFSET = { mad: BAR_HARBOR.mad, median: BAR_HARBOR.median } as const

const RECORD = `28.9:1.3 41.3:-2.9 49.7:2.9 59.6:2.1 62.2:4.8 70.6:5.6 80.5:12.9 91.4:6.6 101.4:5.8 103.9:2.5 112.3:-3.5
122.2:5.6 124.8:2.2 133.2:-1 143.1:2.8 145.7:5.6 164:12 166.5:0.5 174.9:-0.4 184.8:-1.4 187.4:0.1 195.8:7.7 205.7:1.5
208.3:6.6 216.6:4.2 226.6:1.3 229.1:-0.3 237.5:2 247.4:5.8 250:-0.4 258.4:2.8 268.3:2.5 270.8:2 279.2:6.5 289.2:-0.8
291.7:3.7 300.1:-1.7 310:4 312.6:6.7 321:3 330.9:-4.4 333.4:1.7 341.8:2.6 351.8:7.1 354.3:2.2 362.7:4.9 372.6:9.2
375.2:4.1 383.5:-6.1 393.5:3.1 396:2.2 404.4:-0.6 414.3:5.9 416.9:3.8 425.3:3 435.2:6.9 437.8:2.3 446.1:3.9 456.1:-1.2
458.6:1.7 467:2.8 476.9:1.2 479.5:1.1 487.9:9.9 497.8:-0.7 500.4:1.4 508.7:1.2 518.7:-0.2 521.2:-1.8 529.6:4.5 539.5:1.2
542.1:-0.2 550.5:7.4 563:2.9 571.3:4.8 581.3:1.8 583.8:6.5 592.2:-0.4 602.1:1.9 604.7:3 613.1:1.9 623:6.6 625.5:4.9
633.9:1.2 643.9:-4.5 646.4:1.2 654.8:0.8 664.7:3.1 667.3:6.2 675.7:16.4! 685.6:6.9 688.1:9 696.5:2.1 706.5:-0.9 709:0.9
717.4:0.3 727.3:1.3 729.9:3.3 738.2:5.7 748.2:0.8 750.7:6.4 759.1:4.6 769:3.7 780:5.1 789.9:-0.9 792.5:8.4 800.8:2.7
810.8:2.1 813.3:2.2 821.7:9 834.2:2.6 842.6:5.2 852.5:2 855.1:8.5 863.4:13.5 873.4:4.6 875.9:6.5 884.3:18.7! 894.2:14
896.8:4.4 915.1:2.3 917.7:9.9 926:4 936:11.8 938.5:2.9 946.9:6.2 956.8:6 959.4:3.3 967.8:-8.2 977.7:6.5 980.2:6
988.6:5.8 998.6:8.2 1001.1:11 1009.5:12.3 1019.4:5.7 1022:-2.2 1030.4:-0.9 1040.3:9.2 1042.8:3.2 1051.2:9.6 1061.2:6.6
1063.7:2.1 1072.1:12.5 1082:2.4 1084.6:7.5 1092.9:2.3 1102.9:-1.4 1105.4:-2 1113.8:-2.2 1123.7:6.8 1126.3:3.5
1134.7:1.5 1144.6:5.4 1147.2:3.4 1155.5:3 1165.5:-3.7 1168:7.9 1176.4:2 1186.3:8.4 1188.9:3.8 1197.3:2.1 1207.2:4.6
1209.8:7.1 1218.1:4.2 1228.1:6.8 1230.6:-4.8 1239:-3.8 1248.9:-6.2`

/**
 * Every pass of the record, in the order of its days.
 */
export const RESIDUALS: readonly Residual[] = RECORD.split(/\s+/u).map(entry => {
  const [day, cm] = entry.replace('!', '').split(':').map(Number) as [number, number]
  return { cm, day, left: entry.endsWith('!') }
})
