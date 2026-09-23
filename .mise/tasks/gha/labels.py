#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Create or update every label the registry declares on GitHub?"
# MISE description = "Sync the GitHub labels to the registry at `.github/labels.toml`"
"""
Creates or updates every label `.github/labels.toml` declares on the
repository `gh` resolves, from `GH_REPO` when it is set and from the working
tree otherwise.

Each entry runs through `gh label create --force`, which creates a missing
label and updates the color and description of an existing one, and a label
the registry no longer carries is listed for a hand decision.
"""

from pathlib    import Path
from subprocess import check_output, run
from textwrap   import indent
from tomllib    import loads as from_toml


def live_labels() -> set[str]:
    """
    Reads every page of the repository's label listing.

    Returns:
        The name of every label the repository currently carries.
    """
    listing = check_output(
        ["gh", "api", "--paginate", "repos/{owner}/{repo}/labels", "--jq", ".[].name"],
        encoding = "utf-8"
    )
    return set(listing.splitlines())


if __name__ == "__main__":

    labels = from_toml(
        Path(".github/labels.toml").read_text(encoding="utf-8")
    )["labels"]

    for label in labels:
        run(
            [
                "gh", "label", "create",
                label["name"],
                "--color",
                label["color"],
                "--description",
                label["description"],
                "--force"
            ],
            check = True
        )

    if extra := live_labels() - {label["name"] for label in labels}:
        print("labels on the repository the registry does not carry:")
        print(indent("\n".join(sorted(extra)), "  "))
