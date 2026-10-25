/**
 * The filters the closing cue draws through, each in the stage's own units
 * and its noise seeded from the cue's seed: the warp behind wet glass, the
 * letters' drip, the water's sheen, and its foam.
 */
import { node }   from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { H, W }   from '../../stage/schemas.ts'
import { staged } from '../../stage/svg.ts'

/**
 * The letters' drip: noise in columns about a stroke wide, one octave, that
 * pulls each column of a letter down by its own length, so a letter sags like
 * wax rather than tears.
 */
export function dripping(defs: SVGDefsElement, seed: number): {
  filter : SVGFilterElement,
  sag    : SVGFEDisplacementMapElement
} {
  const filter = staged(defs, 'drip', { height: H + 320, width: W, y: -80 })
  node('feTurbulence', {
    baseFrequency : '0.028 0.004',
    numOctaves    : 1,
    result        : 'noise',
    seed          : seed + 1,
    type          : 'fractalNoise'
  }, filter)
  const lean = node('feComponentTransfer', { in: 'noise', result: 'map' }, filter)
  node('feFuncR', { intercept: 0.5, slope: 0, type: 'linear' }, lean)
  node('feFuncG', { intercept: 0, slope: 0.7, type: 'linear' }, lean)
  node('feFuncA', { intercept: 1, slope: 0, type: 'linear' }, lean)
  const sag = node('feDisplacementMap', {
    in               : 'SourceGraphic',
    in2              : 'map',
    scale            : 0,
    xChannelSelector : 'R',
    yChannelSelector : 'G'
  }, filter)
  return { filter, sag }
}

/**
 * Whitewater: soft clouds of white where slow noise stands above a level that
 * rises as the water clears, as strong as the foam's own fill is opaque, so a
 * fill that fades lets the foam fade with it. Hands back the filter beside the
 * number in its matrix that sets the level.
 */
export function frothing(defs: SVGDefsElement, seed: number): { cut: SVGNumber, filter: SVGFilterElement } {
  const filter = staged(defs, 'foam', { height: H, width: W, y: 0 }, null)
  node('feTurbulence', {
    baseFrequency : '0.006 0.012',
    numOctaves    : 4,
    result        : 'noise',
    seed          : seed + 2,
    type          : 'fractalNoise'
  }, filter)
  const froth = node('feColorMatrix', {
    in     : 'noise',
    result : 'froth',
    type   : 'matrix',
    values : '0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 3.2 0 0 0 -2.3'
  }, filter)
  node('feComposite', { in: 'froth', in2: 'SourceGraphic', operator: 'in' }, filter)
  return { cut: froth.values.baseVal.getItem(19), filter }
}

/**
 * The water's sheen: the same kind of drifting noise as the warp's, lit from
 * the upper left, so its ripples catch the light. Hands back the filter beside
 * the offset its noise drifts by.
 */
export function glossing(defs: SVGDefsElement, seed: number): {
  filter : SVGFilterElement,
  sheen  : SVGFEOffsetElement
} {
  const filter = staged(defs, 'gloss', { height: H + 320, width: W, y: -320 })
  node('feTurbulence', {
    baseFrequency : '0.006 0.016',
    numOctaves    : 2,
    result        : 'noise',
    seed          : seed + 3,
    type          : 'fractalNoise'
  }, filter)
  const sheen = node('feOffset', { dx: 0, dy: 0, in: 'noise', result: 'flowing' }, filter)
  const light = node('feSpecularLighting', {
    'class'            : 'tk-water-sheen',
    'in'               : 'flowing',
    'result'           : 'shine',
    'specularConstant' : 1,
    'specularExponent' : 28,
    'surfaceScale'     : 7
  }, filter)
  node('feDistantLight', { azimuth: 235, elevation: 52 }, light)
  node('feComposite', { in: 'shine', in2: 'SourceAlpha', operator: 'in' }, filter)
  return { filter, sheen }
}

/**
 * The warp behind wet glass, across the slide: drifting noise, read only where
 * the image of the water says the glass is wet, in one broad octave, so lines
 * bend in long waves rather than break into teeth.
 */
export function warping(defs: SVGDefsElement, seed: number): {
  filter : SVGFilterElement,
  flow   : SVGFEOffsetElement,
  warp   : SVGFEDisplacementMapElement,
  wet    : SVGFEImageElement
} {
  const filter = staged(defs, 'wet', { height: H + 320, width: W, y: -320 })
  node('feTurbulence', {
    baseFrequency : '0.007 0.016',
    numOctaves    : 1,
    result        : 'noise',
    seed          : seed,
    type          : 'fractalNoise'
  }, filter)
  const flow = node('feOffset', { dx: 0, dy: 0, in: 'noise', result: 'flowing' }, filter)
  node('feColorMatrix', {
    in     : 'flowing',
    result : 'solid',
    type   : 'matrix',
    values : '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1'
  }, filter)
  node('feFlood', { 'flood-color': '#000', 'flood-opacity': 1, 'result': 'dry' }, filter)
  const wet = node('feImage', {
    height              : 1,
    preserveAspectRatio : 'none',
    result              : 'water',
    width               : W,
    x                   : 0,
    y                   : H
  }, filter)
  node('feComposite', { in: 'water', in2: 'dry', operator: 'over', result: 'wetness' }, filter)
  node('feComposite', {
    in       : 'solid',
    in2      : 'wetness',
    k1       : 1,
    k2       : 0,
    k3       : -0.5,
    k4       : 0.5,
    operator : 'arithmetic',
    result   : 'map'
  }, filter)
  const warp = node('feDisplacementMap', {
    in               : 'SourceGraphic',
    in2              : 'map',
    scale            : 0,
    xChannelSelector : 'R',
    yChannelSelector : 'G'
  }, filter)
  return { filter, flow, warp, wet }
}
