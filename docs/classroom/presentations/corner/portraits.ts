/**
 * Each speaker's portrait, a square drawing cropped around the face, under
 * the name it goes by.
 */
import emma   from '../../../assets/team/emma.webp'
import james  from '../../../assets/team/james.webp'
import kaylee from '../../../assets/team/kaylee.webp'

/**
 * Each speaker by the name their portrait goes under.
 */
export type Speaker = keyof typeof PORTRAITS

export const PORTRAITS = { emma, james, kaylee } as const
