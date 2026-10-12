"""
Records each run `tidemark run` computes under `data/runs/`, through the
experiment tracker Apache Hamilton ships, and `mise run data:browse` opens
Hamilton's viewer over every run recorded there.

A run's record holds the settings every step read and the revision of the
code that computed them. Hamilton's tracker records its own hash of every
step's source beside it, which its viewer numbers as the graph's version,
and the revision names what that hash leaves out, meaning the code the steps
call and the libraries they run on. `Legible` writes each table the run
saves in a form that viewer reads.
"""

from functools        import partial
from hamilton.plugins import h_experiments
from hamilton.plugins.polars_post_1_0_0_extensions import PolarsParquetWriter
from hashlib    import sha256
from polars     import DataFrame, List, String, selectors
from pydantic   import BaseModel, StringConstraints
from subprocess import check_output
from typing     import Annotated, Any, ClassVar, Self

from tidemark.pipeline.config import PipelineConfig
from tidemark.storage.store   import Store

type Hexadecimal = Annotated[
    str, StringConstraints(pattern=r"^[0-9a-f]+$", strip_whitespace=True)
]


class Legible(PolarsParquetWriter):
    """
    The Parquet writer Hamilton's polars plugin ships, extended to write
    each table a recorded run saves in a form Hamilton's viewer reads, while
    the step's own frame keeps every column as it is.

    The viewer in apache-hamilton 1.90.0 reads a saved table through pandas
    and passes the first row's values to a function `functools.cache` wraps,
    which builds the model of every row from their types. Its artifacts tab
    then answers a 500 wherever a first value is unhashable or of a type
    pydantic builds no schema for, or wherever a later row holds a value
    pydantic does not validate as that type. Pandas reads a list as a numpy
    array, an instant as its own `Timestamp`, a gap in a column of text as
    a missing float, and a gap in a column of truth values as `None`. This
    writer therefore keeps each column of numbers and writes every other
    column as text, a list as its items joined by commas and a gap as empty
    text.
    """

    def save_data(self, data: DataFrame) -> dict[str, Any]:
        """
        Writes `data` with each column but a number as text.

        Returns:
            What Hamilton records of the file and the table written.
        """
        return super().save_data(
            data.with_columns(
                (
                    selectors.list()
                             .cast(List(String))
                             .list.join(", ")
                ),
                (~(selectors.list() | selectors.numeric())).cast(String)
            ).fill_null("")
        )


class Revision(BaseModel, extra="forbid", frozen=True):
    """
    The code that computed a run, read from the clone the package was
    installed from:

    - `commit`, the commit checked out, as `git rev-parse HEAD` prints it
    - `dirty`, whether the working tree differed from that commit, a file
      git does not track included unless `.gitignore` covers it, as it
      covers `data/` and `.cache/`, which `git status --porcelain` reports
    - `lockfile`, the SHA-256 digest of `uv.lock`, which pins the version of
      every library the run imported
    """

    commit   : Hexadecimal
    dirty    : bool
    lockfile : Hexadecimal

    @classmethod
    def checked_out(cls) -> Self:
        """
        Reads the revision of the clone `Store.repository` resolves.

        `git status --porcelain` prints one line for each changed or
        untracked file and nothing for a clean tree, in a format git's
        documentation states will remain stable across Git versions and
        regardless of user configuration.

        Returns:
            The commit checked out, whether the working tree differs from
            it, and the digest of `uv.lock`.
        """
        repository = Store.repository()
        git        = partial(check_output, cwd=repository, text=True)

        return cls(
            commit   = git(["git", "rev-parse", "HEAD"]),
            dirty    = bool(git(["git", "status", "--porcelain"])),
            lockfile = sha256((repository / "uv.lock").read_bytes()).hexdigest()
        )


class Run(BaseModel, extra="forbid", frozen=True):
    """
    What `tidemark run` records about one run, meaning the settings every
    step read and the revision of the code that computed them.
    """

    revision : Revision
    settings : PipelineConfig

    @classmethod
    def from_settings(cls, settings: PipelineConfig) -> Self:
        """
        Pairs `settings` with the revision of the clone checked out when it
        is called.

        Returns:
            The record of a run reading `settings`.
        """
        return cls(revision=Revision.checked_out(), settings=settings)


class Recorder(h_experiments.ExperimentTracker):
    """
    The experiment tracker Hamilton ships, recording one `Run` as that run's
    configuration under `data/runs/`, in the experiment `experiment` names.

    Hamilton's tracker records the configuration the driver was built with,
    and the graph is built with none, so the hook that would store it stores
    the run's record in its place.
    """

    experiment: ClassVar[str] = "tidemark"

    def __init__(self, run: Run):
        """
        Opens the record under `data/runs/`, where Hamilton's tracker names
        the run by a random identifier and creates a directory for it.

        Args:
            run: The settings and the revision this run is recorded with.
        """
        super().__init__(self.experiment, str(Store().runs))
        self.run = run

    def run_after_graph_construction(self, **_):
        """
        Stores the run's record as the configuration the tracker writes,
        leaving out each setting derived from the others.
        """
        self.config = self.run.model_dump(exclude_computed_fields=True, mode="json")
