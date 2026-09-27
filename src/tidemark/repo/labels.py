"""
Holds `LabelCheck`, which checks the label registry at `.github/labels.toml`
against the release-notes categories, against the palette, and against the
shape of its own rows.
"""

from collections.abc import Iterator
from more_itertools  import duplicates_everseen
from pydantic        import Field, ValidationError

from tidemark.identity.schemas import Palette
from tidemark.repo.checks      import Check
from tidemark.repo.schemas     import Finding, Registry


class LabelCheck(Check):
    """
    The label registry at `.github/labels.toml` meets each rule below:

    - Every label the release-notes categories name exists in the registry
    - Every registry label sits in exactly one category
    - The file declares nothing but its rows
    - A row carries a name, a description, and a color of six lowercase hex
      digits, and no other key
    - No two labels share a name or a color
    - Every color is one the palette holds, and every hue the palette keeps
      for a label alone is one a label wears

    A color is compared with the palette as the hex `Palette.colors` holds,
    so a label keeps a palette color however the palette names it, while a
    hue the palette keeps for a label alone is named where no label wears
    it. A file or a row that fails the parse ends the check there, because
    every comparison after it reads the registry that failed to build.
    The label table in `.github/CONTRIBUTING.md` is held to the registry
    by `docs:render`, which writes that table from it, and `RenderCheck`
    reports where the two differ.
    """

    palette: Palette = Field(default_factory=Palette.shipped)
    """
    The palette whose colors a label may take, and whose label hues a label
    must wear.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each field that fails the registry's parse, or else each label
        that breaks one of the rules above.
        """
        try:
            labels = Registry.read(self.tree).labels
        except ValidationError as invalid:
            for detail in invalid.errors(include_url=False):
                yield Finding(
                    file    = Registry.file,
                    message = f"{'.'.join(map(str, detail['loc']))}: {detail['msg']}"
                )
            return

        declared = {label.name for label in labels}
        named    = [
            label
            for category in self.tree.parsed(
                ".github/release.yml"
            )["changelog"]["categories"]
            for label in category["labels"]
            if label != "*"
        ]
        categorized = set(named)

        yield from self.listed(
            categorized - declared,
            "release.yml names labels the registry lacks"
        )
        yield from self.listed(
            declared - categorized,
            "registry labels in no release.yml category"
        )
        yield from self.listed(
            set(duplicates_everseen(named)),
            "labels in more than one release.yml category"
        )
        yield from self.listed(
            set(duplicates_everseen(label.name for label in labels)),
            "labels the registry declares more than once"
        )
        yield from self.listed(
            set(duplicates_everseen(label.color for label in labels)),
            "label colors shared by more than one label"
        )

        worn = {label.hex for label in labels}
        yield from self.listed(
            worn - set(self.palette.colors.values()),
            "label colors the palette lacks"
        )
        yield from self.listed(
            {name for name, hue in self.palette.labels.items() if hue.hex not in worn},
            "hues the palette keeps for a label that no label wears"
        )
