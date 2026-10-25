/**
 * Each speaker's portrait, a square drawing cropped around the face, under
 * the name it goes by.
 */
import emma   from '../portraits/emma.webp'
import james  from '../portraits/james.webp'
import kaylee from '../portraits/kaylee.webp'

/**
 * Each speaker by the name their portrait goes under.
 */
export type Speaker = keyof typeof PORTRAITS

export const PORTRAITS = { emma, james, kaylee } as const
