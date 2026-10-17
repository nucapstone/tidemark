"""
Holds `descendants`, which walks every class extending a class, so a test
draws its cases from the classes a package declares.
"""

from collections.abc import Iterator


def descendants(kind: type) -> Iterator[type]:
    """
    Walks every class extending `kind`, at any depth beneath it.
    """
    for child in kind.__subclasses__():
        yield child
        yield from descendants(child)
