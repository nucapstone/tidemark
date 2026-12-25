"""
Holds `PlainFile`, the snapshot extension `[tool.pytest]` names as the
default, so a run whose tests assert no snapshot still scans each `fixtures`
directory for text snapshots alone.
"""

from syrupy.extensions.single_file import SingleFileSnapshotExtension, WriteMode


class PlainFile(SingleFileSnapshotExtension):
    """
    Writes each snapshot as a plain text file at
    `fixtures/<module>/<test>.txt` beside the tests that read it, the
    `fixtures` directory named by the `--snapshot-dirname` option in
    `[tool.pytest]`.
    """

    _write_mode    = WriteMode.TEXT
    file_extension = "txt"
