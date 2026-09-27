"""
Removes the files the fetches wrote under `data/`. The `data:clean` task
runs this command behind a confirmation prompt.
"""

from tidemark.storage.cache import Store


def clean():
    """
    Removes every entry under `data/` except `data/provided/`, which holds
    the stakeholder's files, `data/runs/`, which holds the record of each
    run, and `.gitkeep`, which keeps the directory in git.

    Examples:
        Empty `data/` of everything a fetch wrote, keeping the files the
        stakeholder shared by hand and the record of each run, which the task
        asks to confirm first:

        ```bash
        mise run data:clean
        ```
    """
    Store().clean()
