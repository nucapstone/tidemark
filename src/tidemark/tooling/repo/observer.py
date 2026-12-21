"""
Observe the original check in the release environment. Nothing written
during computation is evidence of a normal return until the parent also
checks the process exit and the complete set of comparisons.
"""

from json    import dumps
from numpy   import ndarray
from pathlib import Path
from polars  import DataFrame, Series, concat
from sys     import argv

from tidemark.site.identity.terminal import Screen
from tidemark.sources.storage.tables import Tables
from tidemark.tooling.cli.compare    import compare
from tidemark.tooling.cli.measure    import measure


def observe(command: str, folder: Path, historical: bool) -> int:
    """
    Preserve each original result and record typed frames outside the clone.
    """
    drift   = Tables.drift
    drifted = Screen.drifted
    calls   = {}
    lines   = []
    returns = []
    points  = folder / "points"
    points.mkdir()
    passes = selections(points) if historical else []

    def capture(self, live: Tables) -> list[str]:
        """
        Keep the original result and the two validated frames.
        """
        result = drift(self, live)
        name   = type(self).__name__
        if name in calls:
            raise ValueError(f"Repeated comparison of {name}")
        calls[name] = {}
        if set(self.schemas()) != set(type(self).model_fields):
            raise ValueError(f"Incomplete schemas for {name}")
        for table, schema in self.schemas().items():
            calls[name][table] = schema.to_schema().unique or []
            for label, values in (("shipped", self), ("live", live)):
                getattr(values, table).write_parquet(
                    folder / f"{name}.{table}.{label}.parquet"
                )
        lines.extend(result)
        return result

    def terminal(self, differences: list[str]) -> int:
        """
        Require the terminal to report only the observed differences.
        """
        result = drifted(self, differences)
        if differences != lines:
            raise ValueError("Unexpected differences outside the captured tables")
        returns.append(result)
        return result

    Tables.drift   = capture
    Screen.drifted = terminal
    result         = {"compare": compare, "measure": measure}[command](check=True)
    if returns != [result] or result != int(bool(lines)):
        raise ValueError("The check did not return through its comparison")
    if historical and command == "compare" and not passes:
        raise ValueError("Missing sample selections")
    if command == "compare" and passes:
        concat(passes).write_parquet(points / "passes.parquet")
    (folder / "completed.json").write_text(
        dumps({"calls": calls, "returned": result}),
        encoding = "utf-8"
    )
    return result


def selections(folder: Path) -> list[DataFrame]:
    """
    Record the rows used by the 1.3.0 reduction and by its separate
    measurement screen. All wrapped calls return their original result.
    """
    from tidemark.analysis.matchup.measures import Measure
    from tidemark.analysis.pipeline.config  import Reduction, Reference
    from tidemark.analysis.pipeline.graph   import Graph
    from tidemark.sources.swot.heights      import Gathered

    read        = Gathered.read
    kept        = Reduction.kept
    differences = Measure.differences.func
    pending     = {}
    passes      = []

    def gather(part: DataFrame, reference: Reference) -> Gathered:
        """
        Keep the identity columns until the reduction selects its rows.
        """
        gathered = read(part, reference)
        pending[id(gathered.heights)] = part
        return gathered

    def retain(self, heights: ndarray) -> ndarray:
        """
        Observe the mask applied to the original heights before resampling.
        """
        mask = kept(self, heights)
        part = pending.pop(id(heights), None)
        if part is not None:
            passes.append(
                part.select(
                    "station",
                    "product",
                    "cycle_number",
                    "pass_number",
                    "time",
                    "latitude",
                    "longitude"
                ).with_columns(kept=Series(mask))
            )
        return mask

    def measured(self) -> DataFrame | None:
        """
        Record the sample identifiers remaining after the coastal filter.
        """
        frame = differences(self)
        if frame is not None:
            frame.select(
                "level",
                "file",
                "cycle_number",
                "pass_number",
                "corrected",
                "band",
                "time",
                "cross_track"
            ).write_parquet(folder / f"{self.series.station}.parquet")
        return frame

    Graph.destination = classmethod(lambda cls: folder.parent.parent / "hamilton")
    Gathered.read            = staticmethod(gather)
    Reduction.kept           = retain
    Measure.differences.func = measured
    return passes


if __name__ == "__main__":
    raise SystemExit(observe(argv[1], Path(argv[2]), argv[3] == "1.3.0"))
