"""
Holds `tabulated`, the assertion every table on a page is held to, shared by
the tests of each record a page shows as a table.
"""


def tabulated(*, headers: str, keys: list[str], rendered: str):
    """
    Asserts `rendered` opens on `headers` ruled off by one `---` per column,
    carries one row per key in `keys` in that order, and holds no empty
    cell, since an empty cell reads to a visitor as an omission.
    """
    header, ruled, *rows = rendered.splitlines()

    assert header == headers
    assert ruled == "|" + "---|" * (headers.count(" | ") + 1)
    assert [row.split(" | ")[0] for row in rows] == [f"| `{key}`" for key in keys]
    assert all(cell.strip(" |*") for row in rows for cell in row.split(" | "))
