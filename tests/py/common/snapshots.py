"""
Holds `snapshotted`, which packs the files it is given into the tars of
their packs, ingests each into an OCI layout, and assembles the snapshot
pinning them, as `tidemark pack` assembles one.
"""

from collections.abc import Mapping
from pathlib         import Path

from tidemark.sources.storage.oci      import (
    LayerDescriptor, OciLayout, PACK_LAYER_MEDIA_TYPE, SnapshotManifest
)
from tidemark.sources.storage.releases import Pack


def snapshotted(
    layout : OciLayout,
    packs  : Mapping[Pack, Mapping[str, bytes]],
    *,
    root   : Path
) -> SnapshotManifest:
    """
    Writes each file of each pack under `root/data/` at its path below
    `data/`, packs each pack's files into its tar under `root/packs/`,
    ingests each tar into `layout`, and assembles the snapshot pinning them
    beside a notice and an empty `parts.json`.

    Returns:
        The snapshot, its blobs held in `layout`.
    """
    data, built = root / "data", root / "packs"
    layers: list[LayerDescriptor] = []
    built.mkdir(exist_ok=True, parents=True)

    for pack, held in packs.items():
        for name, content in held.items():
            (data / name).parent.mkdir(exist_ok=True, parents=True)
            (data / name).write_bytes(content)

        written = pack.tar.write_measured(
            [data / name for name in held],
            directory = built,
            root      = data
        )
        digest, size = layout.put_file(written.path)
        layers.append(
            LayerDescriptor(
                digest            = digest,
                files             = written.files,
                media_type        = PACK_LAYER_MEDIA_TYPE,
                pack              = str(pack),
                size              = size,
                title             = pack.asset,
                uncompressed_size = written.uncompressed_size
            )
        )

    notice, parts = built / "NOTICE.md", built / "parts.json"
    notice.write_text("notice\n", encoding="utf-8")
    parts.write_text("{}\n", encoding="utf-8")

    return SnapshotManifest.assembled(
        layers,
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )
