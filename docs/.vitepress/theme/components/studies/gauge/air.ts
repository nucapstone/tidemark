/**
 * What the drawing assumes about sound in air: its speed in meters a second at
 * 0 °C and what each degree adds, the common linear form of the relation, which
 * `studies/gauge` does not cite. The page's sources state that the speed
 * depends on the air's temperature, not this form.
 */
const SOUND = { at0: 331.3, perDegree: 0.606 } as const
/**
 * The length of air the drawing draws, in meters, a size no source gives.
 */
const PATH = 3

export const speed = (celsius: number): number => SOUND.at0 + SOUND.perDegree * celsius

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
 * The line on the drawing's face.
 */
export const SKETCH = 'The sizes are illustrative, not measured, on a 3 m path with sound at 331.3 + 0.606 T m/s, a relation the drawing assumes.'
