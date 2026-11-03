"""
Holds `cloned`, which makes a directory a git clone of its own, so a run
recorded there reads its revision from that clone, `RecordedRun`, one run
of the steps the package ships recorded in such a clone, and `tided`, which
saves the water levels at Bar Harbor that run pairs its passes with.
"""

from common.geodesy  import converting
from common.granules import revisit
from common.samples  import surrounding
from common.series   import saved_levels, whole_month
from common.services import Answering
from functools       import partial
from pathlib         import Path
from pydantic        import BaseModel
from pytest          import MonkeyPatch
from subprocess      import run
from typing          import Self

from tidemark.gauges.catalog  import Catalog
from tidemark.pipeline.config import Level
from tidemark.pipeline.graph  import Graph
from tidemark.storage.store   import Store
from tidemark.swot.samples    import Samples


class RecordedRun(BaseModel, extra="forbid", frozen=True):
    """
    One run of the steps the package ships, recorded in a clone of its own
    that holds the pass over the Bar Harbor gauge `revisit` keeps in two
    cycles, with eight Level 3 samples near the gauge on the first and eight
    Level 2 samples on the second, which the `samples` step reads as the
    case wrote them rather than staging the parts again, beside the geoid
    grid and the GNSS table `converting` writes and the water levels at Bar
    Harbor `tided` saves, held as what the run returned under the name of
    each step beside the clone's `data/runs/`, which holds the run's record.
    """

    results : dict[str, object]
    runs    : Path

    @classmethod
    def revisiting(cls, gitignore: Path, root: Path) -> Self:
        """
        Records the run in `root`, made a clone through `cloned` beside a
        copy of `gitignore`, with `Store.repository` pointed at `root` until
        the run is computed.
        """
        cloned(root, gitignore)

        with MonkeyPatch.context() as patch:
            patch.setattr(Store, "repository", classmethod(lambda cls: root))
            patch.setattr(Samples, "update", lambda table, cores: {})
            revisit()
            converting(patch)
            surrounding(8, Level.L3)
            surrounding(8, Level.L2, cycle_number=30, start=-27.2)
            tided(patch)

            return cls(results=Graph.over(recorded=True).compute(), runs=Store().runs)


def cloned(directory: Path, gitignore: Path):
    """
    Makes `directory` a git clone holding one commit of what it already
    holds beside a `uv.lock` and a copy of `gitignore`, so the clone ignores
    what a run writes exactly as the repository does.
    """
    git = partial(run, capture_output=True, check=True, cwd=directory)

    (directory / "uv.lock").write_text("version = 1\n", encoding="utf-8")
    gitignore.copy(directory / ".gitignore")

    git(["git", "init"])
    git(["git", "add", "--all"])
    git(
        [
            "git", "-c", "commit.gpgsign=false", "-c", "user.email=tests@tidemark.fyi",
            "-c", "user.name=Tidemark", "commit", "--message", "Clone a revision"
        ]
    )


def tided(patch: MonkeyPatch):
    """
    Saves a six-minute water level at Bar Harbor across the first three
    hours of 2025-03-04 and 2025-03-25, the two days the pass `revisit`
    keeps crosses the gauge, answering the Data API through `patch`.
    """
    saved_levels(
        Answering(patch),
        whole_month(2025, 3),
        Catalog.shipped().series("NWLON_8413320")[0],
        *(
            (f"2025-03-{day:02} {minute // 60:02}:{minute % 60:02}", 1.0, "v")
            for day in (4, 25)
            for minute in range(0, 180, 6)
        )
    )
