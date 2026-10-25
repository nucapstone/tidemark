/**
 * One run of a line whose backticks mark code, as a docstring or a step's box
 * writes it, beside whether the run is code, with its backticks left off.
 */
export interface Piece {
  code : boolean
  text : string
}

/**
 * Splits `line` into its runs of prose and of code, where every second run
 * between backticks is code, leaving out any run that holds nothing.
 */
export const coded = (line: string): Piece[] => line.split('`')
  .map((text, index) => ({ code: index % 2 === 1, text }))
  .filter(piece => piece.text)
