"""
Holds `tabulated`, the assertion every table on a page is held to, shared by
the tests of each record a page shows as a table.
"""


def tabulated(*, headers: str, keys: list[str], rendered: str):
    """
    Asserts `rendered` opens on `headers` ruled off by one `---` per column,
    carries one row per key in `keys` in that order, and holds no empty
    cell, since an empty cell reads to a visitor as an omission, naming each
    empty cell it finds by its row's key and its column's header.
    """
    header, ruled, *rows = rendered.splitlines()

    assert header == headers
    assert ruled == "|" + "---|" * (headers.count(" | ") + 1)
    assert [row.split(" | ")[0] for row in rows] == [f"| `{key}`" for key in keys]
    assert [
        (row.split(" | ")[0], column.strip(" |"))
        for row in rows
        for column, cell in zip(header.split(" | "), row.split(" | "), strict=True)
        if not cell.strip(" |*")
    ] == []
