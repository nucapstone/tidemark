/**
 * The parts the 2.0 talk's slides share: a figure set over a caption and a
 * line under it, in the type the talk's sheet sets for each.
 */
import type { Scene } from '../../beats/scene.ts'

/**
 * A figure, its caption in the mono face's capitals, and a quiet line under
 * it, standing from `y` at `x`, where `hue` is the class the figure takes its
 * color from.
 */
export function figure(
  sc     : Scene,
  x      : number,
  y      : number,
  big    : string,
  caption: string,
  sub    : string,
  hue    : string,
  parent : Element = sc.svg
): { figure: SVGTextElement, group: SVGGElement } {
  const group  = sc.g({}, parent)
  const value = sc.text(x, y, big, `tk-fig ${hue}`, {}, group)
  sc.text(x, y + 54, caption, 'tk-cap', {}, group)
  sc.text(x, y + 88, sub, 'tk-note', {}, group)
  return { figure: value, group }
}
