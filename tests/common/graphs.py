"""
Builds each graph a test draws its cases from once for the whole run, the
graph the package ships among them, so a module reads the steps a graph
declares at collection without building the graph again in every case.
"""

from functools import cache

from tidemark.pipeline.graph import Graph


@cache
def built(*modules: str) -> Graph:
    """
    Builds the graph over the steps `modules` define, or over the steps the
    package ships where none is named, on the default settings.
    """
    return Graph.over(None, *modules)
