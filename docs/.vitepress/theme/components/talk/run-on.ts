/** Marks a box with more below it, whose last line then fades out. */
export function markRunOn(box: HTMLElement): void {
  box.toggleAttribute('data-more', box.scrollHeight - box.clientHeight - box.scrollTop > 1)
}

/** Marks a box again as it scrolls. */
export function markScrolled(event: Event): void {
  markRunOn(event.currentTarget as HTMLElement)
}
