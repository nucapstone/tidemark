"""
Verify completed table comparisons from one replay or one release proof.
The rules name the physical quantities that admit numerical error. The one
historical correction also binds the selected observations and the original
data.
"""

from collections.abc import Iterable, Sequence
from hashlib         import sha256
from pathlib         import Path
from polars          import DataFrame, Int64, col, read_parquet, read_parquet_schema
from pydantic        import BaseModel, Field, model_validator
from sys             import platform
from tomllib         import loads
from typing          import Annotated, Literal, Self

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.findings   import Findings
from tidemark.analysis.network.fitted     import Accuracy
from tidemark.analysis.temperature.fitted import Temperature
from tidemark.analysis.tides.fitted       import Tides
from tidemark.sources.storage.tables      import Tables

OBSERVER    = Path(__file__).with_name("observer.py")
RULES       = Path(__file__).parent / "manifests" / "replay-rules.toml"
type Bound  = Annotated[float, Field(allow_inf_nan=False, ge=0, strict=True)]
type Digest = Annotated[str, Field(pattern="^[0-9a-f]{64}$")]


class Completion(BaseModel, frozen=True, extra="forbid"):
    """
    What returned inside a release's interpreter, before its process exited.
    """

    calls    : frozendict[str, frozendict[str, list[str]]]
    returned : Literal[0, 1]

    @classmethod
    def groups(cls) -> dict[str, type[Tables]]:
        """
        Names each record of tables a completion record can list, reading
        the analysis modules only once a check asks for them.
        """
        return {
            group.__name__: group for group in (
                Comparison, Findings, Tides, Accuracy, Temperature
            )
        }

    def validate_run(self, command: str, status: int, tag: str | None):
        """
        Require the complete comparison for this command and release.
        """
        expected = ["Comparison"]
        if command == "measure":
            expected = ["Findings"]
        elif tag != "1.3.0":
            expected.append("Tides")
            if tag not in ("1.4.0", "1.5.0"):
                expected.extend(("Accuracy", "Temperature"))
        if self.returned != status or list(self.calls) != expected:
            raise ValueError(f"Incomplete {command} comparison")
        for name, tables in self.calls.items():
            names = set(self.groups()[name].model_fields)
            if name == "Tides" and tag in ("1.4.0", "1.5.0"):
                names.discard("modeled")
            if set(tables) != names:
                raise ValueError(f"Incomplete {name} tables")


class Correction(BaseModel, frozen=True, extra="forbid"):
    """
    A single audited selection. Row numbers address the shipped tables
    sorted on their original unique keys, under the pinned release commit.
    """

    original    : frozendict[Literal["compare", "measure"], Digest]
    reference   : frozendict[str, frozendict[str, frozendict[int, int | float]]]
    selections  : frozendict[Literal["compare", "measure"], Digest]
    tag         : Literal["1.3.0"]
    commit      : str = Field(pattern="^[0-9a-f]{40}$")
    data_digest : str = Field(pattern="^sha256:[0-9a-f]{64}$")


class Limit(BaseModel, frozen=True, extra="forbid"):
    """
    A numerical budget in one physical unit, applied to named outputs only.
    """

    absolute : Bound
    columns  : frozendict[str, tuple[str, ...]]
    reason   : str   = Field(min_length=1)
    relative : Bound = 0.0
    unit     : str   = Field(min_length=1)


class Verification(BaseModel, frozen=True, extra="forbid"):
    """
    The independent verdict and the original exit of one table check.
    """

    exact_exit     : int
    verdict        : Literal["exact", "numerical", "erratum", "failed"]
    errata_applied : tuple[str, ...]        = ()
    max_deltas     : frozendict[str, float] = frozendict()
    reason         : str = ""


class Rules(BaseModel, frozen=True, extra="forbid"):
    """
    The complete comparison policy for a replay.
    """

    limits  : frozendict[str, Limit]
    version : Literal[1]
    erratum : Correction | None = None

    def bounds(self, table: str) -> dict[str, tuple[float, float]]:
        """
        Read the limits for a table, leaving every other value exact.
        """
        return {
            column: (rule.absolute, rule.relative)
            for rule in self.limits.values()
            for column in rule.columns.get(table, ())
        }

    @model_validator(mode="after")
    def checked(self) -> Self:
        """
        Reject misspelled, repeated, discrete, and identifying columns.
        """
        available = {
            name: group
            for group in Completion.groups().values()
            for name in group.model_fields
        }
        seen = set()
        for rule in self.limits.values():
            for name, columns in rule.columns.items():
                if name not in available:
                    raise ValueError(f"Unknown table {name}")
                group  = available[name]
                schema = read_parquet_schema(group.destination(name))
                keys   = group.schemas()[name].to_schema().unique or ()
                for column in columns:
                    if (
                        (name, column)     in seen
                        or column          in keys
                        or column      not in schema
                        or not schema[column].is_float()
                    ):
                        raise ValueError(f"Invalid numerical rule for {name}.{column}")
                    seen.add((name, column))
        if self.erratum is None:
            return self
        for name, overrides in self.erratum.reference.items():
            for column, changes in overrides.items():
                if (name, column) not in seen and (name, column) not in {
                    ("departures", "beyond"),
                    ("departures", "samples"),
                    ("residuals", "rmsd"),
                    ("spreads", "beyond"),
                    ("spreads", "samples"),
                    ("traces", "samples")
                }:
                    raise ValueError(f"Invalid historical result for {name}.{column}")
                if column == "samples" and any(
                    not isinstance(
                        value,
                        int
                    ) or value < 0 for value in changes.values()
                ):
                    raise ValueError(f"Invalid sample count for {name}")
        return self

    def judged(
        self,
        frames     : Iterable[tuple[str, Sequence[str], DataFrame, DataFrame]],
        *,
        status     : int,
        correction : Correction | None = None
    ) -> Verification:
        """
        Compares each table's shipped and live frames within the limits,
        holding the live frame to the corrected reference where `correction`
        names the table.

        Args:
            frames: Each table's name, unique key, shipped frame, and live
                    frame.
            status: How the exact check of the same frames exited.
            correction: The audited rows that stand in for the shipped ones.

        Returns:
            The verdict beside `status` and the largest change in each column.

        Raises:
            ValueError: Where `status` disagrees with the frames, or a
                        corrected row lies outside its table.
        """
        exact    = True
        maximum  = {}
        failures = []
        for table, keys, before, after in frames:
            limits = self.bounds(table)
            raw    = Tables.compare(before, after, limits=limits, unique=keys)
            exact &= raw.exact
            maximum.update(
                {f"{table}.{column}": delta for column, delta in raw.max_deltas.items()}
            )
            result = raw
            if correction is not None and table in correction.reference:
                reference = before.sort(keys)
                for column, changes in correction.reference[table].items():
                    values = reference[column].clone()
                    for index, value in changes.items():
                        if not 0 <= index < len(values):
                            raise ValueError("Invalid correction row")
                        values[index] = value
                    reference = reference.with_columns(values)
                result = Tables.compare(reference, after, limits=limits, unique=keys)
            if not result.passed:
                failures.append(table)
        if exact != (status == 0):
            raise ValueError("The original result disagrees with its captured tables")
        if failures:
            return Verification(
                exact_exit = status,
                max_deltas = maximum,
                verdict    = "failed",
                reason     = "Unexplained differences in " + ", ".join(failures)
            )
        return Verification(
            errata_applied = () if correction is None else (correction.tag,),
            exact_exit     = status,
            max_deltas     = maximum,
            verdict        =
                "exact" if exact else "numerical" if correction is None else "erratum"
        )

    @classmethod
    def read(cls) -> Self:
        """
        Read the packaged rules as a single document.
        """
        return cls.model_validate(loads(RULES.read_text(encoding="utf-8")))


def selection(folder: Path, *, traces: Path | None = None) -> str:
    """
    Bind the selected observations to their gauge and input coordinates.
    Sorting row identities leaves worker scheduling out of the result.
    """
    digest = sha256()
    files  = sorted(folder.glob("*.parquet"))
    if not files:
        raise ValueError("Missing selection evidence")
    if traces is not None and files != [folder / "passes.parquet"]:
        raise ValueError("Missing pass selections")
    for path in files:
        rows = read_parquet(path).with_columns(
            col("time").cast(Int64)
        )
        if rows.is_empty():
            raise ValueError("Empty selection evidence")
        if traces is not None:
            keys     = ["station", "cycle_number", "pass_number", "product"]
            expected = read_parquet(traces).select(*keys, "samples")
            rows     = rows.join(expected, how="semi", on=keys)
            counts   = rows.group_by(keys).agg(col("kept").sum().alias("samples"))
            if not counts.sort(keys).equals(expected.sort(keys)):
                raise ValueError("Selected observations disagree with the pass counts")
            if rows.drop("kept").n_unique() != len(rows):
                raise ValueError("An observation appears twice in one pass")
        elif rows.n_unique() != len(rows):
            raise ValueError(f"Repeated observation at {path.stem}")
        digest.update(path.name.encode())
        digest.update(b"\0")
        digest.update(
            (
                rows.sort(rows.columns)
                    .write_csv()
                    .encode()
            )
        )
    return digest.hexdigest()


def verify(
    command : str,
    folder  : Path,
    rules   : Rules,
    *,
    commit  : str,
    digest  : str | None,
    status  : int,
    tag     : str | None
) -> Verification:
    """
    Never treat a process error as numerical drift. Check the unmodified
    result first, then compare the same frames against the applicable
    reference. A different selection cannot borrow the correction.
    """
    completed = Completion.model_validate_json((folder / "completed.json").read_bytes())
    completed.validate_run(command, status, tag)
    correction = rules.erratum
    historic   = tag == "1.3.0"
    adjusted   = historic and status == 1
    if historic:
        if correction is None:
            raise ValueError(f"No audited correction for {command} on {tag}")
        selected = correction.selections if adjusted else correction.original
        if command not in selected:
            raise ValueError(f"No audited correction for {command} on {tag}")
        if (
            commit    != correction.commit
            or digest != correction.data_digest
            or (adjusted and platform != "linux")
        ):
            raise ValueError("Historical correction does not cover this source")
        traces = (
            folder / "Comparison.traces.live.parquet" if command == "compare" else None
        )
        if selection(folder / "points", traces=traces) != selected[command]:
            raise ValueError("Unrecognized sample selection")

    return rules.judged(
        (
            (
                table, keys,
                *(
                    read_parquet(folder / f"{group}.{table}.{side}.parquet")
                    for side in ("shipped", "live")
                )
            )
            for group, tables in completed.calls.items()
            for table, keys in tables.items()
        ),
        correction = correction if adjusted else None,
        status     = status
    )
