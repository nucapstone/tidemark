import { SECTIONS, type Section } from '../../site/registries.ts'

/**
 * Each section's plate, under its slug.
 */
export type Plates = Readonly<Record<SoundedSlug, SectionPlate>>

/**
 * How long a page takes to read, a minute for every `rate` of its words. The
 * rate is the average silent reading rate of adults reading nonfiction in
 * English, 238 words a minute, which Brysbaert (2019) found across 190
 * studies, doi 10.1016/j.jml.2019.104047.
 */
export interface Reading {
  rate: number
}

/**
 * One page of a section as the plate names it, by its title, its address, and
 * the minutes it takes to read.
 */
export interface SectionPage {
  link    : string
  minutes : number
  title   : string
}

/**
 * What the window shows of one section, meaning the page its rung opens on and
 * the section's other pages but its overview.
 */
export interface SectionPlate {
  opener : SectionPage
  others : readonly SectionPage[]
}

/**
 * A section First Soundings stands on its staff.
 */
export type Sounded = Extract<Section, { slug: SoundedSlug }>

/**
 * The slug of a section First Soundings stands on its staff.
 */
export type SoundedSlug = (typeof SOUNDED)[number]

export const READING: Reading = { rate: 238 }
/**
 * The sections a new reader takes first, which First Soundings stands on its
 * staff.
 */
export const SOUNDED = ['background', 'data', 'methods', 'reproduce'] as const satisfies readonly Section['slug'][]
/**
 * Each section First Soundings stands on its staff, in the order the site
 * registers the sections.
 */
export const SOUNDINGS: readonly Sounded[] = SECTIONS.filter((section): section is Sounded =>
  SOUNDED.some(slug => slug === section.slug))
