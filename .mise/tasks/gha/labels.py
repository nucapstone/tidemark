#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Create or update every label the registry declares on GitHub?"
# MISE description = "Sync the GitHub labels to the registry at `.github/labels.toml`"
"""
Creates or updates every label `.github/labels.toml` declares, as the
`gha:labels` task, on the repository `gh` resolves, which is the one
`GH_REPO` names when it is set and the working tree's otherwise. The task
reads the registry as a `Mirror`.

Each entry runs through `gh label create --force`, which creates a missing
label and updates the color and description of an existing one, and a label
the registry no longer carries is listed for a hand decision.
"""

from subprocess import check_output, run
from textwrap   import indent

from tidemark.repo.schemas import Registry


class Mirror(Registry):
    """
    The label registry as the task mirrors it onto the repository `gh`
    resolves.
    """

    @property
    def stray(self) -> set[str]:
        """
        Reads every page of the repository's label listing for the labels
        the registry does not declare.
        """
        listing = check_output(
            [
                "gh", "api", "--paginate",
                "repos/{owner}/{repo}/labels", "--jq", ".[].name"
            ],
            encoding = "utf-8"
        )
        return set(listing.splitlines()) - {label.name for label in self.labels}

    def apply(self):
        """
        Creates or updates every label the registry declares, then lists
        each label on the repository the registry does not declare, for the
        user to keep or delete by hand.
        """
        for label in self.labels:
            run(
                [
                    "gh", "label", "create", label.name, "--color",
                    label.color, "--description", label.description, "--force"
                ],
                check = True
            )

        if stray := self.stray:
            print("labels on the repository the registry does not carry:")
            print(indent("\n".join(sorted(stray)), "  "))


if __name__ == "__main__":

    Mirror.read().apply()
