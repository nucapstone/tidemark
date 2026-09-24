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
    """
    Store().clean()
