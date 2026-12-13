#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Create or update every label the registry declares on GitHub?"
# MISE description = "Sync the GitHub labels to the registry at `.github/settings.toml`"
"""
Creates or updates every label `.github/settings.toml` declares, as the
`gha:sync:labels` task, on the repository `gh` resolves. The task reads the
registry as a `Mirror` and the name of each label the repository carries
through `gh label list`.

Each entry runs through `gh label create --force`, which creates a missing
label and updates the color and description of an existing one, and a label
the registry no longer carries is listed for a hand decision.
"""

from task_io  import GhCall
from textwrap import indent

from tidemark.tooling.repo.schemas import Registry


class Mirror(Registry):
    """
    The label registry as the task mirrors it onto the repository `gh`
    resolves.
    """

    @property
    def stray(self) -> set[str]:
        """
        Reads the name of each label the repository carries through `gh
        label list`, up to a thousand of them, for the labels the registry
        does not declare.
        """
        return {
            label["name"]
            for label in GhCall.of(
                "label",
                "list",
                "--json",
                "name",
                "--limit",
                "1000"
            ).read()
        } - self.names

    def apply(self):
        """
        Creates or updates every label the registry declares, then lists
        each label on the repository the registry does not declare, for the
        user to keep or delete by hand.
        """
        for label in self.labels:
            GhCall.of(
                "label",
                "create",
                label.name,
                "--color",
                label.color,
                "--description",
                label.description,
                "--force"
            ).call()

        if stray := self.stray:
            print("labels on the repository the registry does not carry:")
            print(indent("\n".join(sorted(stray)), "  "))


if __name__ == "__main__":

    Mirror.read().apply()
