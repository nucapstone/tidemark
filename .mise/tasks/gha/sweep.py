#!/usr/bin/env python3
# MISE description = "Delete every artifact one workflow run uploaded"
"""
Deletes every artifact one workflow run uploaded, as the `gha:sweep` task
that the `🧹 Sweep` job of the `🌊 Data` workflow runs with the runner's
own interpreter and the `gh` installed on it once the `🧺 Attach` job has
attached the tars they carried, so they stop counting toward the account's
artifact storage within the run rather than a day after it. `Sweep` reads
the run's artifacts through GitHub's REST API and deletes each under the
job's `actions: write` permission, printing a line for each.
"""

from argparse    import ArgumentParser
from dataclasses import dataclass
from task_io     import GhCall
from typing      import Self


@dataclass(frozen=True)
class Sweep:
    """
    The workflow run whose artifacts are deleted, by the number GitHub gives
    it.
    """

    run: str

    def apply(self):
        """
        Deletes each artifact the run uploaded, in the order GitHub lists
        them, printing a line naming each and the bytes it held.
        """
        listing   = GhCall.listing(f"actions/runs/{self.run}/artifacts").read()
        artifacts = [artifact for page in listing for artifact in page["artifacts"]]

        for artifact in artifacts:
            GhCall.api(f"actions/artifacts/{artifact['id']}", method="DELETE").call()
            print(
                f"deleted {artifact['name']}, {artifact['size_in_bytes']:,} bytes, "
                f"from run {self.run}"
            )

    @classmethod
    def read(cls) -> Self:
        """
        Reads the run's number from the command line.
        """
        parser = ArgumentParser(prog="gha:sweep")
        parser.add_argument("run", help="The number of the workflow run.")

        return cls(run=parser.parse_args().run)


if __name__ == "__main__":

    Sweep.read().apply()
