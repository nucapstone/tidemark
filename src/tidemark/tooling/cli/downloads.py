"""
Prints how many times GitHub has served the tars of AVISO's Level 3 product
each published release carries, which the AVISO License asks a share at
scale to keep a record of (§7.3). The `data:downloads` task runs `tidemark
downloads`.
"""

from tidemark.site.identity.terminal     import Failure, Item, Sheet, documented, indented
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Pack, Release
from tidemark.tooling.cli.screen         import screen


def downloads() -> int:
    """
    Prints how many times GitHub has served the tars of AVISO's Level 3
    Unsmoothed product each published release carries, one row per release,
    newest first, through `gh`, writing nothing. The tars a release carries,
    one for each cycle and each in pieces where it is large, count as the
    most served of their files, and a release carrying no such tar, as one
    whose tars earlier releases carry, prints no row.

    Returns:
        The exit status, 1 where `gh` cannot read the releases, after a
        failure line naming why, and 0 otherwise.

    Examples:
        Print the record of each release's Level 3 tar:

        ```bash
        mise run data:downloads
        ```
    """
    shown = screen()
    pack  = Pack.SWOT_L3_UNSMOOTHED

    try:
        releases = Release.every()
    except Unseeded as why:
        shown.errors.print(
            Failure(
                item    = pack.asset,
                link    = documented("reproduce/commands#tidemark-downloads"),
                problem = str(why),
                remedy  = "gh auth status"
            )
        )
        return 1

    shown.console.print(
        indented(
            Sheet.counts(
                [
                    Item(
                        count = release.served(pack),
                        label = release.tag,
                        rest  = ("download", pack.asset)
                    )
                    for release in releases
                    if pack.matching(release.carried)
                ]
            )
        )
    )

    return 0
