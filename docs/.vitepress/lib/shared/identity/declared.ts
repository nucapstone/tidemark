/**
 * The custom property the site declares a value as, under the value's name
 * after `--tm-`, each point escaped, since a scale's step is named for the
 * value it holds, as in `1.75`.
 */
export const property = (name: string): string => `--tm-${name.replaceAll('.', String.raw`\.`)}`

/**
 * A declared value, under its name after `--tm-`, as the custom property the
 * site declares it as, such as `stroke-1.3` for a stroke weight.
 */
export const declared = (name: string): string => `var(${property(name)})`
