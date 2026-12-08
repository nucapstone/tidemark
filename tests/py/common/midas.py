"""
Writes `line`, one line of NGL's table of MIDAS velocities, and `written`,
the table those lines make, shared by the tests of `MidasTable`, of
`tidemark fetch gnss`, and of the steps that convert each pass's height,
beside `MEASURED`, the velocities a posed rebuild records.
"""

from tidemark.analysis.geodesy.motion import MidasTable, Velocity

MEASURED = frozendict(
    BRU6 = Velocity(
        gauges        = ("Hohonu_tide_Bath_ME",),
        rate_up       = 0.001,
        rate_up_sigma = 0.0005
    )
)
"""
The velocity of one station, read by one gauge, which `rebuilding` has
`MidasTable.measured` record in place of reading NGL's table.
"""


def line(
    *,
    latitude  : float,
    longitude : float,
    sigma     : float,
    span      : float,
    station   : str,
    up        : float
) -> str:
    """
    Writes one line of NGL's table, its twenty-seven columns separated by
    runs of spaces, with every column the table reads set from the arguments
    and every other column zero.
    """
    columns     = ["0"] * 27
    columns[0]  = station
    columns[1]  = "MIDAS5"
    columns[4]  = f"{span}"
    columns[10] = f"{up}"
    columns[13] = f"{sigma}"
    columns[24] = f"{latitude}"
    columns[25] = f"{longitude}"

    return "  ".join(columns)


def written(*lines: str) -> MidasTable:
    """
    Writes `lines`, each one line of NGL's table, as the table under
    `data/gnss/` of whichever data root the store points at.

    Returns:
        The request naming that table.
    """
    table = MidasTable()

    table.directory.mkdir(parents=True)
    table.path.write_text("".join(f"{each}\n" for each in lines), encoding="utf-8")

    return table
