"""
Pins GoMOFS's water level around a gauge, covering the instant each name
form of NCEI's files reads, the catalog a month lists, the hours around
a look a fetch requests and the month whose catalog lists a late one, the
cells and the hours a fetch writes and leaves alone, the cells it writes
for a gauge it writes no hour for, the instant a file has to hold, the level
read between two hours, and the cell nearest a position.
"""

from common.series import utc
from datetime      import timedelta
from numpy         import arange, array, isnan, ndarray, ones
from polars        import DataFrame, Series
from pytest        import MonkeyPatch, approx, fixture, mark, param, raises
from requests      import HTTPError
from types         import SimpleNamespace

from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.sources.gauges.exceptions import Misdated
from tidemark.sources.gauges.frames     import KEY
from tidemark.sources.gauges.nowcasts   import GomofsField, GomofsNowcasts
from tidemark.sources.services.schemas  import Fetched
from tidemark.sources.storage.store     import Store
from tidemark.sources.swot.exceptions   import Truncated
from tidemark.sources.swot.schemas      import Reach

GAUGE  = "NWLON_8413320"
LOOK   = utc(2025, 7, 1, 10, 30)
LISTED = (
    "nos.gomofs.2ds.n001.20240908.t00z.nc", "gomofs.t06z.20240909.2ds.n006.nc",
    "gomofs.t06z.20240909.3ds.n006.nc", "nos.gomofs.stations.nowcast.20240908.t18z.nc"
)
"""
The files a month's catalog lists, a `2ds` nowcast in each name form beside
a `3ds` nowcast and a stations file.
"""
CATALOG = (
    '<catalog xmlns="http://www.unidata.ucar.edu/namespaces/thredds/InvCatalog/v1.0">'
        '<dataset name="2024/09/">'
    + "".join(
        f'<dataset name="{name}" urlPath="model-gomofs-files/2024/09/{name}"/>'
        for name in LISTED
    )
    + "</dataset></catalog>"
)


@fixture
def nowcasts(data: object) -> GomofsNowcasts:
    """
    Builds the request around Bar Harbor within 2 km, the box of which holds
    the middle three columns and rows of the grid `gridded` draws.
    """
    return GomofsNowcasts(
        reach   = Reach(gauges=((44.392, -68.205),), meters=2000),
        station = GAUGE
    )


def gridded() -> tuple:
    """
    Draws a grid of five rows 0.01 degrees of latitude apart and five
    columns 0.015 degrees of longitude apart around Bar Harbor, every cell
    wet but the middle one.
    """
    latitude, longitude = (
        44.392 + 0.01 * (arange(25).reshape(5, 5) // 5 - 2),
        -68.205 + 0.015 * (arange(25).reshape(5, 5) % 5 - 2)
    )
    mask       = ones((5, 5))
    mask[2, 2] = 0

    return latitude, longitude, mask


@fixture
def cuts(monkeypatch: MonkeyPatch) -> list:
    """
    Stands in for NCEI's catalog listing a field each hour of `LOOK`'s day,
    the grid `gridded` draws, and each field holding its hour's count of
    hours since `LOOK` plus 100 times each cell's row and its column.

    Returns:
        Each field cut, as its hour beside the rows and the columns cut.
    """
    hours = [utc(2025, 7, 1, hour) for hour in range(24)]
    cut   = []
    monkeypatch.setattr(
        GomofsField,
        "listed",
        classmethod(
            lambda cls, month: [
                cls(path=f"{hour:%Y%m%d%H}", time=hour)
                for hour in hours
                if (hour.year, hour.month) == (month.year, month.month)
            ]
        )
    )
    monkeypatch.setattr(GomofsField, "grid", lambda self: gridded())

    def answered(self: GomofsField, columns: range, rows: range) -> ndarray:
        """
        Records the cut and answers with a field of the cut's shape.
        """
        cut.append((self.time, rows, columns))

        return (
            (self.time - LOOK).total_seconds() / 3600
            + 100 * arange(rows.start, rows.stop)[:, None]
            + arange(columns.start, columns.stop)
        )

    monkeypatch.setattr(GomofsField, "cut", answered)

    return cut


@mark.parametrize(
    "path, time",
    [
        param(
            "model-gomofs-files/2024/08/nos.gomofs.2ds.n001.20240801.t00z.nc",
            utc(2024, 7, 31, 19),
            id = "older form, first hour"
        ),
        param(
            "model-gomofs-files/2024/09/gomofs.t00z.20240910.2ds.n006.nc",
            utc(2024, 9, 10),
            id = "newer form, cycle's hour"
        ),
        param(
            "model-gomofs-files/2024/09/gomofs.t18z.20240910.2ds.n003.nc",
            utc(2024, 9, 10, 15),
            id = "newer form, third hour"
        ),
        param(
            "model-gomofs-files/2024/09/gomofs.t18z.20240910.3ds.n003.nc",
            None,
            id = "not 2ds"
        )
    ]
)
def test_a_file_s_name_reads_the_hour_its_ocean_time_holds(path: str, time: object):
    """
    Asserts that each name form reads the instant the file's `ocean_time`
    holds, its cycle's hour less six hours plus its nowcast hour, as NCEI's
    files read, and that another kind of file reads none.
    """
    found = GomofsField.named(path)

    assert (found and found.time) == time


def test_a_cut_refuses_a_file_holding_another_instant(monkeypatch: MonkeyPatch):
    """
    Asserts that a cut whose `ocean_time` reads another instant than the
    file's name raises, and that one reading the same instant gives the
    field.
    """
    field = GomofsField(
        path = "model-gomofs-files/2025/07/x.nc",
        time = utc(2025, 7, 1, 10)
    )

    def answer(seconds: float) -> dict:
        """
        Answers with `ocean_time` at `seconds` since 2016 and a field of
        one cell.
        """
        return {
            "ocean_time" : SimpleNamespace(data=array([seconds])),
            "zeta"       : SimpleNamespace(data=array([[[0.25]]]))
        }

    held = 299_757_600.0

    monkeypatch.setattr(GomofsField, "requested", lambda self, clauses: answer(held))
    assert field.cut(columns=range(3, 4), rows=range(2, 3)).tolist() == [[0.25]]

    monkeypatch.setattr(
        GomofsField,
        "requested",
        lambda self, clauses: answer(held + 3600)
    )
    with raises(Misdated, match="rather than 2025-07-01 10:00"):
        field.cut(columns=range(3, 4), rows=range(2, 3))


@mark.parametrize(
    "offset, hours",
    [
        param(timedelta(), [10, 11], id="mid hour"),
        param(timedelta(minutes=-29, seconds=-30), [9, 10, 11], id="past the hour"),
        param(timedelta(minutes=29, seconds=30), [10, 11, 12], id="before the hour")
    ]
)
def test_a_fetch_wants_the_hours_around_each_look_within_a_minute(
    hours  : list[int],
    offset : timedelta
):
    """
    Asserts that the hours wanted around a look are the two around it,
    widened by the hour beyond where the look sits within a minute of one.
    """
    assert GomofsNowcasts.wanted(Series([LOOK + offset])) == [
        utc(2025, 7, 1, hour) for hour in hours
    ]


def test_a_fetch_keeps_the_cells_it_holds(
    cuts        : list,
    monkeypatch : MonkeyPatch,
    nowcasts    : GomofsNowcasts
):
    """
    Asserts that a fetch into a directory already holding the cells writes
    its hours beside them, reading no grid.
    """
    Store.prepare(nowcasts.directory, nowcasts)
    nowcasts.keep(*gridded())
    monkeypatch.setattr(GomofsField, "grid", lambda self: [][0])

    assert nowcasts.fetch(
        DataFrame({"seen": [True], "time": [LOOK], KEY: [GAUGE]})
    ) == 2
    assert len(cuts) == 2


@mark.usefixtures("cuts")
def test_a_level_is_read_between_the_hours_on_either_side(nowcasts: GomofsNowcasts):
    """
    Asserts that the level at each cell at an instant is interpolated
    linearly between the fields of the hours on either side, in the order of
    the file of cells, and is NaN where the directory lacks one of them.
    """
    nowcasts.fetch(DataFrame({"seen": [True], "time": [LOOK], KEY: [GAUGE]}))

    levels = nowcasts.levels(
        Series([LOOK + timedelta(minutes=15), LOOK + timedelta(hours=1)])
    )

    assert levels.shape == (2, nowcasts.wet.height)
    assert levels[0] == approx(
        (0.25 + 100 * nowcasts.wet["row"] + nowcasts.wet["column"]).to_numpy()
    )
    assert isnan(levels[1]).all()


def test_a_fetch_reads_a_late_hour_from_its_cycle_s_month(
    cuts        : list,
    monkeypatch : MonkeyPatch,
    nowcasts    : GomofsNowcasts
):
    """
    Asserts that a fetch around a look late on a month's last day finds its
    hours in the following month's catalog, where the cycle six hours later
    files them.
    """
    hours = [utc(2025, 6, 30, 22), utc(2025, 6, 30, 23)]
    monkeypatch.setattr(
        GomofsField,
        "listed",
        classmethod(
            lambda cls, month: [
                cls(path=f"{hour:%Y%m%d%H}", time=hour) for hour in hours
            ] if (month.year, month.month) == (2025, 7) else []
        )
    )

    assert nowcasts.fetch(
        DataFrame(
            {"seen": [True], KEY: [GAUGE], "time": [utc(2025, 6, 30, 22, 30)]}
        )
    ) == 2
    assert sorted(time for time, _, _ in cuts) == hours


def test_a_fetch_writes_the_wet_cells_in_reach_and_each_listed_hour_once(
    cuts     : list,
    nowcasts : GomofsNowcasts
):
    """
    Asserts that a fetch writes the wet cells inside the box around the
    reach, cuts each hour around a look the fetched passes hold at the
    gauge to the rows and the columns those cells span, leaves out an hour
    the catalog lacks and the looks it does not hold, and writes nothing a
    second time.
    """
    looks = DataFrame(
        {
            "seen" : [True, False, True],
            KEY    : [GAUGE, GAUGE, "other"],
            "time" : [LOOK, LOOK + timedelta(hours=2), LOOK + timedelta(hours=4)]
        }
    )

    assert nowcasts.fetch(looks) == 2
    assert nowcasts.fetch(looks) == 0
    assert sorted(cuts) == [
        (utc(2025, 7, 1, 10), range(1, 4), range(1, 4)),
        (utc(2025, 7, 1, 11), range(1, 4), range(1, 4))
    ]
    assert nowcasts.wet.select("row", "column").rows() == [
        (row, column)
        for row in range(1, 4)
        for column in range(1, 4)
        if (row, column) != (2, 2)
    ]
    assert [path.name for path in nowcasts.written] == [
        "20250701T10.parquet", "20250701T11.parquet"
    ]
    assert nowcasts.item.count == 2


def test_a_field_asks_the_dap2_service_and_retries_a_cut_short_answer(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a field asks the `.dods` address of its file for the
    clauses it names, joined by commas, and reads an answer cut short as a
    refusal a later attempt may pass while another error raises at once.
    """
    asked = []
    monkeypatch.setattr(
        GomofsField,
        "answered",
        classmethod(lambda cls, url, read: asked.append(url) or "answer")
    )
    field = GomofsField(
        path = "model-gomofs-files/2025/07/x.nc",
        time = utc(2025, 7, 1, 10)
    )

    assert field.requested(["ocean_time", "zeta[0:1:0]"]) == "answer"
    assert asked == [
        "https://www.ncei.noaa.gov/thredds/dodsC/"
        "model-gomofs-files/2025/07/x.nc.dods?ocean_time,zeta[0:1:0]"
    ]
    assert GomofsField.refused(Truncated("short"))
    assert not GomofsField.refused(ValueError("other"))


def test_a_grid_reads_each_cell_s_position_and_mask_in_one_request(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a field's grid requests `lat_rho`, `lon_rho`, and
    `mask_rho` in one request and gives them in that order.
    """
    asked = []
    monkeypatch.setattr(
        GomofsField,
        "requested",
        lambda self, clauses: asked.append(clauses) or {
            name: SimpleNamespace(data=array([[value]]))
            for value, name in enumerate(clauses)
        }
    )
    field = GomofsField(
        path = "model-gomofs-files/2025/07/x.nc",
        time = utc(2025, 7, 1, 10)
    )

    assert [each.tolist() for each in field.grid()] == [[[0]], [[1]], [[2]]]
    assert asked == [["lat_rho", "lon_rho", "mask_rho"]]


def test_a_month_s_catalog_lists_each_2ds_nowcast_in_either_form(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a month's catalog lists the `2ds` nowcast files in both
    name forms and leaves out every other file.
    """
    asked = []
    monkeypatch.setattr(
        Fetched,
        "answered",
        classmethod(
            lambda cls, url: asked.append(url) or SimpleNamespace(
                content = CATALOG.encode()
            )
        )
    )

    assert [field.time for field in GomofsField.listed(utc(2024, 9, 1))] == [
        utc(2024, 9, 7, 19),
        utc(2024, 9, 9, 6)
    ]
    assert asked == [
        "https://www.ncei.noaa.gov/thredds/catalog/"
        "model-gomofs-files/2024/09/catalog.xml"
    ]


def test_a_reach_wider_than_the_unsmoothed_one_sets_the_box(data: object):
    """
    Asserts that the request around a gauge takes the wider of the two
    reaches and the gauge's own position.
    """
    built = GomofsNowcasts.over(
        PipelineConfig(reach_m=60_000),
        GAUGE,
        DataFrame(
            {
                "latitude"  : [44.392, 43.0],
                "longitude" : [-68.205, -70.0],
                KEY         : [GAUGE, "other"]
            }
        )
    )

    assert (built.reach.meters, built.reach.gauges) == (60_000, ((44.392, -68.205),))


@mark.parametrize(
    "looks",
    [
        param(
            DataFrame(
                {"seen": [True], KEY: [GAUGE], "time": [LOOK + timedelta(days=3)]}
            ),
            id = "no hour listed"
        ),
        param(
            DataFrame(
                {
                    "seen" : [False, True, True],
                    KEY    : [GAUGE, "other", "other"],
                    "time" : [LOOK, LOOK + timedelta(days=40), LOOK]
                }
            ),
            id = "no look at the gauge"
        )
    ]
)
def test_a_fetch_writes_the_cells_from_the_first_field_where_it_writes_no_hour(
    cuts        : list,
    looks       : DataFrame,
    monkeypatch : MonkeyPatch,
    nowcasts    : GomofsNowcasts
):
    """
    Asserts that a fetch writing no hour for the gauge, where the catalog
    lists none of its hours or no look the fetched passes hold reaches it,
    still writes the wet cells, read from the first field the catalog lists
    in the month of the earliest look.
    """
    grids = []
    monkeypatch.setattr(
        GomofsField,
        "grid",
        lambda self: grids.append(self.time) or gridded()
    )

    assert nowcasts.fetch(looks) == 0
    assert (cuts, grids, nowcasts.written) == ([], [utc(2025, 7, 1)], [])
    assert nowcasts.wet.height == 8


@mark.parametrize(
    "longitude, cells, distance",
    [
        param(-68.205, ([(1, 2)], [(3, 2)]), 1112, id="dry cell beneath"),
        param(-68.209, ([(2, 1)],), 874, id="column nearer than row")
    ]
)
def test_the_nearest_wet_cell_lies_where_the_grid_puts_it(
    cells     : tuple,
    distance  : float,
    longitude : float,
    nowcasts  : GomofsNowcasts
):
    """
    Asserts that the cell nearest a position is the nearest wet one, passing
    over the dry cell beneath it, at its distance on the sphere, and that
    a column 0.011 degrees of longitude away beats a row 0.01 degrees of
    latitude away, as the longitude's scale at the gauge's latitude sets.
    """
    latitude, grid, mask = gridded()
    nowcasts.directory.mkdir(parents=True)
    nowcasts.keep(latitude, grid, mask)

    found, measured = nowcasts.nearest(
        latitude  = array([44.392]),
        longitude = array([longitude])
    )

    assert nowcasts.wet[found].select("row", "column").rows() in cells
    assert measured == approx([distance], abs=1)


@mark.parametrize(
    "status, listed",
    [param(404, [], id="no folder"), param(403, None, id="refused")]
)
def test_a_month_the_catalog_holds_no_folder_for_lists_nothing(
    listed      : list | None,
    monkeypatch : MonkeyPatch,
    status      : int
):
    """
    Asserts that a month whose catalog answers 404, as one the archive holds
    no folder for does, lists no file, and that another refusal raises.
    """

    def refused(url: str):
        """
        Answers with the error status the case names.
        """
        raise HTTPError(f"{status}", response=SimpleNamespace(status_code=status))

    monkeypatch.setattr(Fetched, "answered", classmethod(lambda cls, url: refused(url)))

    if listed is None:
        with raises(HTTPError):
            GomofsField.listed(utc(2025, 9, 1))
    else:
        assert GomofsField.listed(utc(2025, 9, 1)) == listed


def test_reading_cells_no_fetch_wrote_names_the_task(nowcasts: GomofsNowcasts):
    """
    Asserts that reading the cells around a gauge no fetch has cut raises,
    naming the task that fetches them.
    """
    with raises(FileNotFoundError, match="mise run data:fetch:tides"):
        nowcasts.wet
