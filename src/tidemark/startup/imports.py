"""
Sets how every interpreter the environment starts loads the modules it
imports, through `start`, the startup entry point the package installs in
`site-packages` as `tidemark.start`, which `site` calls once it has put each
path a `.pth` file names on `sys.path`.
"""

from os  import environ
from sys import set_lazy_imports, set_lazy_imports_filter, stdlib_module_names

# `PACKAGES` names the packages whose imports load lazily, meaning the
# package, the hooks, and the draft lint, the libraries every command's
# interface loads, and the standard library.
PACKAGES = (
    frozenset(
        {
            "cyclopts", "drafts", "hooks", "pydantic",
            "pydantic_settings", "rich", "tidemark"
        }
    )
    | stdlib_module_names
)


def lazily(importer: str | None, name: str, fromlist: tuple[str, ...] | None) -> bool:  # prose: ignore[unsorted-positionals]
    """
    Lets an import that a module of one of `PACKAGES` makes load lazily,
    binding its name at once and loading the module where a line first reads
    that name.

    Every other module's imports load as each runs, since `pandas` sets a
    capsule its compiled modules read only as an import runs, and pytest's
    assertion rewriting reads names its own modules import while it finds a
    module, so loading either of them lazily raises.

    Args:
        importer : The name of the module the import runs in, or `None`
                   where the import runs outside a module.
        name     : The name of the module the import loads.
        fromlist : The names a `from` import binds.
    """
    return importer is not None and importer.partition(".")[0] in PACKAGES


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
