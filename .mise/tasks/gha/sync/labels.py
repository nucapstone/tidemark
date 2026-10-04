#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Create or update every label the registry declares on GitHub?"
# MISE description = "Sync the GitHub labels to the registry at `.github/labels.toml`"
"""
Creates or updates every label `.github/labels.toml` declares, as the
`gha:sync:labels` task, on the repository `gh` resolves. The task reads
the registry as a `Mirror` and each label the repository carries as a
`ListedLabel`.

Each entry runs through `gh label create --force`, which creates a missing
label and updates the color and description of an existing one, and a label
the registry no longer carries is listed for a hand decision.
"""

from pydantic import BaseModel
from task_io  import GhCall
from textwrap import indent

from tidemark.repo.schemas import Registry


class ListedLabel(BaseModel, extra="ignore", frozen=True):
    """
    One label the repository carries, as GitHub's label listing returns it.
    """

    name: str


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
        return {
            label.name
            for label in GhCall.listing("labels").entries(ListedLabel.model_validate)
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
