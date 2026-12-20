"""
Both the CLI and the `data:clean` task confirm the directory opened by
`Store.clean` before removing fetched files.
"""

from tidemark.sources.storage.store import Store


def clean(*, yes: bool = False) -> int:
    """
    Remove fetched files after confirmation. Keep provided files and run
    records.

    Args:
        yes: Confirm cleanup without a terminal prompt.

    Examples:
        Review the data directory before removing fetched files. Cleanup
        skips active generations, unrelated files and linked targets.

        ```bash
        mise run data:clean
        ```

        Confirm cleanup in an unattended run.

        ```bash
        mise run data:clean -- --yes
        ```
    """
    try:
        Store().clean(yes=yes)
    except (OSError, ValueError) as error:
        print(error)
        return 1
    return 0
