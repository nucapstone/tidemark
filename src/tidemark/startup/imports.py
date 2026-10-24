"""
Sets how every interpreter the environment starts loads the modules it
imports, through `start`, the startup entry point the package installs in
`site-packages` as `tidemark.start`, which `site` calls once it has put each
path a `.pth` file names on `sys.path`.
"""

from os  import environ
from sys import set_lazy_imports, set_lazy_imports_filter

# An import that a module of a package in `EAGER` makes loads as it runs, since
# each package raises once its own imports load lazily.
# `_pytest` reads names its own modules import while its assertion rewriting finds
# a module, which raises `ImportCycleError` (pytest-dev/pytest#14632, with a fix in
# pytest-dev/pytest#14844).
# `pandas` ships compiled modules that read the `_pandas_datetime_CAPI` capsule
# its `__init__` sets only as an import runs (pandas-dev/pandas#71173, with a fix
# in pandas-dev/pandas#71178).
# `polars` resolves `int_range` to the submodule of the same name once
# `int_ranges` is read.
# `pyarrow` builds the functions of `pyarrow.compute` at import from the names
# `pyarrow._compute` binds, which a lazy import leaves as placeholders.
# `requests` loads `requests.adapters` lazily, after a test's warning filter has
# replaced the ignore `requests/__init__.py` sets for urllib3's `DependencyWarning`,
# so the warning raises under the suite's `error` filter.
EAGER = frozenset({"_pytest", "pandas", "polars", "pyarrow", "requests"})


def lazily(importer: str | None, name: str, fromlist: tuple[str, ...] | None) -> bool:  # prose: ignore[unsorted-positionals]
    """
    Lets every import load lazily, binding its name at once and loading
    the module where a line first reads that name, except an import that a
    module of one of `EAGER` makes, which loads as it runs.

    Args:
        importer : The name of the module the import runs in, or `None`
                   where the import runs outside a module.
        name     : The name of the module the import loads.
        fromlist : The names a `from` import binds.
    """
    return importer is None or importer.partition(".")[0] not in EAGER


def start():
    """
    Makes each import at the top of a module that `lazily` lets load lazily
    a lazy one, and turns Hamilton's autoload off, which would otherwise
    import its extension for every library installed once Hamilton's
    decorators load.
    """
    environ["HAMILTON_AUTOLOAD_EXTENSIONS"] = "0"

    set_lazy_imports_filter(lazily)
    set_lazy_imports("all")
