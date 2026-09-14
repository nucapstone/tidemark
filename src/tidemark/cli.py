"""
Exposes the `tidemark` command, which reports the package version and lists
the pipeline stages as each one lands as a subcommand.
"""

from cyclopts           import App
from importlib.metadata import metadata

app = App(
    help = metadata("tidemark")["Summary"],
    name = "tidemark"
)
