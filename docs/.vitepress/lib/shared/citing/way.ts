/**
 * A citation a reader followed to its entry in the list of sources, as the
 * address its number links to, which names the entry, and the name of the
 * anchor beside its number, which the entry's back arrow to it links.
 */
export interface Followed {
  anchor : string
  entry  : string
}

/**
 * Finds the back arrow returning from the entry `address` names to the
 * citation the reader followed to it, by the address the arrow links.
 *
 * Args:
 *   address  : The fragment of the page's address, which names its target.
 *   followed : The citation the reader followed last, if any.
 *
 * Returns:
 *   The arrow's address, or `undefined` where no citation the reader followed
 *   leads to the entry the address names.
 */
export const wayBack = (address: string, followed?: Followed): string | undefined =>
  followed?.entry === address ? `#${followed.anchor}` : undefined
