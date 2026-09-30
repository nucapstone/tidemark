/**
 * How the fetch's lanes are laid out and how the dot runs down them.
 *
 * The drawing is `width` across, each lane's middle standing at its `across`,
 * and the two outer lanes sit on a band `band.half` either side of their
 * middle and `band.inset` inside the drawing's edges. Each lane's name stands
 * `heads.y` down beside its icon, `heads.gap` past the head's left edge, and
 * is centered as one with the icon by taking `heads.advance` for each letter.
 * The icon stands `heads.icon` in from that edge and `heads.lift` above the
 * name's baseline, drawn at `heads.scale`, and a pointer anywhere across the
 * band within `heads.reach` of that line holds the lane.
 *
 * The first row's line stands `rows.first` down and each row after it
 * `rows.pitch` lower, the drawing ending `rows.foot` below the last. A step's
 * box stands `box.half` either side of its lane's middle and `box.tall` above
 * and below its row's line, its corners rounded by `box.round`, its icon
 * drawn at `box.scale` and centered `box.icon` left of the middle, and its
 * words opening `box.words` left of it. A question stands `ask.half` either side of its middle, its icon
 * and words at `ask.icon` and `ask.words`, and its answers fill the last
 * `ask.cap` of its width, each word `ask.word` in from the cap's edge on the
 * baseline `ask.yes` or `ask.no` sets. A box's one line of words sits on the
 * baseline `words.one`, and two sit from `words.two` down, `words.leading`
 * apart. A link turning down a gutter rounds each corner by `bend`.
 *
 * The dot stands `dot.radius` across its middle inside a halo `dot.halo`
 * across, and runs `run.pace` units a second, easing into and out of that
 * pace over `run.ramp` seconds. A column narrower than `narrow` pixels lists the
 * route alone in place of the lanes, each step taking `run.step` units of the
 * run.
 */
export interface Lanes {
  across : { disk: number, erddap: number, fetch: number }
  ask    : { cap: number, half: number, icon: number, no: number, word: number, words: number, yes: number }
  band   : { half: number, inset: number }
  bend   : number
  box    : { half: number, icon: number, round: number, scale: number, tall: number, words: number }
  dot    : { halo: number, radius: number }
  heads  : {
    advance : number
    gap     : number
    icon    : number
    lift    : number
    reach   : number
    scale   : number
    y       : number
  }
  narrow : number
  rows   : { first: number, foot: number, pitch: number }
  run    : { pace: number, ramp: number, step: number }
  width  : number
  words  : { leading: number, one: number, two: number }
}

export const LANES: Lanes = {
  across : { disk: 112, erddap: 548, fetch: 330 },
  ask    : { cap: 44, half: 106, icon: 92, no: 14.6, word: 19, words: 80, yes: -7.2 },
  band   : { half: 108, inset: 4 },
  bend   : 12,
  box    : { half: 100, icon: 83, round: 8, scale: 1.2, tall: 22, words: 66 },
  dot    : { halo: 11.5, radius: 5.2 },
  heads  : { advance: 7.7, gap: 21, icon: 7, lift: 4, reach: 24, scale: 1.1, y: 34 },
  narrow : 560,
  rows   : { first: 88, foot: 42, pitch: 56 },
  run    : { pace: 720, ramp: 0.35, step: 180 },
  width  : 660,
  words  : { leading: 15.5, one: 4.5, two: -4 }
}
