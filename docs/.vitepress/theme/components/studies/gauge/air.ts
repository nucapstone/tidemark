/**
 * Sound's speed in air in meters a second, 331.85 at 0 °C and growing with the
 * root of one plus 0.00183 for each degree, the relation Theodoro and
 * colleagues correct their ultrasonic water-level sensors with (*their
 * Equation 4*), cited on `studies/gauge` as `theodoro2023`.
 */
const SOUND = { at0: 331.85, perDegree: 0.00183 } as const
/**
 * The length of air the drawing draws, in meters, a size no source gives.
 */
const PATH = 3

export const speed = (celsius: number): number => SOUND.at0 * Math.sqrt(1 + SOUND.perDegree * celsius)

/**
 * The sensor's error in meters, with the speed taken from what it assumes and
 * the echo's time set by what the sound really crossed, long where the sensor
 * assumes faster air than the sound met, which reports the water lower.
 */
const error = (assumed: number, crossed: number, path: number = PATH): number =>
  path * speed(assumed) / speed(crossed) - path

/**
 * The same error as signed centimeters.
 */
export const centimeters = (assumed: number, crossed: number): number => error(assumed, crossed) * 100

/**
 * The line on the drawing's face, either side of the air's temperature T,
 * which the drawing sets in the math italic.
 */
export const SKETCH = [`Illustrative, not measured, on a ${PATH} m path with sound at ${SOUND.at0}√(1 + ${SOUND.perDegree} `, ') m/s, after Theodoro et al. 2023.'] as const
