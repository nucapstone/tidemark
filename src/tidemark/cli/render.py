"""
Rewrites the generated block on every reference page under `docs/`, or
reports how far each has drifted from what the generators produce now. The
`docs:render` task runs this command.
"""

from tidemark.docs.pages import Page


def render(*, check: bool = False) -> int | str:
    """
    Rewrites the generated block on each reference page under `docs/`,
    meaning the page that names every `tidemark` subcommand and the page
    that names every `mise` task.

    Each block sits between a pair of Markdown comment markers, and a
    rewrite replaces only what lies between that pair, so every hand-written
    sentence around a block survives untouched.

    Args:
        check: Renders the same blocks without writing any page, prints how
               far each page has drifted from what its generator renders
               now, and exits 1 where any of them differs.

    Returns:
        One line naming each page written, or the status the run exits
        with, meaning 1 where any page carries no marker pair and, under
        `--check`, 1 where any page has drifted.
    """
    pages = Page.every()

    if not check:
        if unpaired := [page for page in pages if page.pieces is None]:
            print("\n".join(page.unpaired for page in unpaired))

            return 1

        for page in pages:
            page.write()

        return "\n".join(f"Wrote {page.path}" for page in pages)

    differences = [line for page in pages for line in page.drift]
    print("\n".join(differences or ["Every page is current"]))

    return 1 if differences else 0
