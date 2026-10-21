"""
Writes `line`, one line of NGL's table of MIDAS velocities, shared by the
tests of `MidasTable` and of `tidemark fetch gnss`.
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
