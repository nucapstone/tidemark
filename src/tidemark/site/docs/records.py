"""
Holds what `docs:render` reads off the package to document it,
meaning each service record `tidemark.sources.gauges.schemas`,
`tidemark.sources.swot.schemas`, and `tidemark.sources.swot.aviso` read a
response through, the columns of a table the package keeps, and the palette.
The records fill the records page and the file the front page reads,
`tidemark.site.docs.holdings` sets the columns out, and the palette fills
the tables of the identity page.
"""

from functools import cached_property
from inspect   import getmembers, isclass
from pathlib   import Path
from pydantic  import BaseModel, Field
from typing    import ClassVar, Self

from tidemark.analysis.pipeline.schemas import DeclaredStep
from tidemark.site.docs.outputs         import Region, Table
from tidemark.site.identity.schemas     import Palette
from tidemark.site.identity.title       import Title
from tidemark.site.identity.values      import Faces
from tidemark.sources.gauges            import schemas as gauges
from tidemark.sources.gauges.frames     import TableSchema
from tidemark.sources.services.schemas  import Retrieved
from tidemark.sources.swot              import aviso, schemas as swot


class Attribute(BaseModel, extra="forbid", frozen=True):
    """
    One field of a record, as the JSON Schema Pydantic writes for it
    describes the field.
    """

    declared: frozendict

    @property
    def description(self) -> str:
        """
        Reads the field's description as one table cell holds it.
        """
        return Table.cell(self.declared["description"])

    @property
    def kind(self) -> str:
        """
        Names the type the field holds in plain words, reading a reference
        as the record it names, a union as its alternatives, an array as a
        list of whatever it holds, an object as a map from text to whatever
        each of its values holds, and a format, such as a date, ahead of the
        type it is written in.
        """
        named = {
            "boolean"   : "true or false",
            "date"      : "date",
            "date-time" : "date and time",
            "integer"   : "whole number",
            "null"      : "empty",
            "number"    : "number",
            "string"    : "text"
        }
        match self.declared:
            case {"$ref": reference}: return f"`{reference.rpartition('/')[2]}`"
            case {"anyOf": alternatives}:
                return " or ".join(
                    Attribute(declared=alternative).kind for alternative in alternatives
                )
            case {"items": items, "type": "array"}:
                return f"list of {Attribute(declared=items).kind}"
            case {"additionalProperties": values, "type": "object"}:
                return f"map from text to {Attribute(declared=values).kind}"
            case {"format": written}: return named[written]
            case _: return named[self.declared["type"]]


class Columns(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The columns of a table the package writes, in the order the frame
    schema's `columns` lists them, the key first, each beside what it holds
    and, where the schema names one, the service that fills it.
    """

    model: type[TableSchema]
    """
    The schema the table is checked against.
    """

    joined: frozendict[str, str] = frozendict()
    """
    What each column the tables join on holds in the written table, by the
    column's name, in place of its own description.
    """

    @property
    def listed(self) -> list[dict[str, str | dict[str, str]]]:
        """
        Lists each column by name beside what it holds, on one line without
        the closing period a docstring carries, beside the service that
        fills it wherever the schema names one in the column's metadata, as
        the station table's schema does for every column, and beside how a
        granule of each level holds it wherever the metadata says, as the
        samples table's schema does.
        """
        declared = self.model.to_schema().columns
        metadata = {name: column.metadata or {} for name, column in declared.items()}
        return [
            {
                "holds" : DeclaredStep.summarized(declared[name].description),
                "name"  : name
            }
            | (
                {"filled": source}
                if (source := metadata[name].get("source"))
                else {}
            )
            | (
                {"held": dict(held)}
                if (held := metadata[name].get("held"))
                else {}
            )
            for name in self.model.columns()
        ]

    @property
    def table(self) -> str:
        """
        Writes one row per column, naming what it holds, or what `joined`
        gives a column the tables join on, and, where the schema names one,
        the service that fills it.
        """
        listed = self.listed
        filled = any("filled" in column for column in listed)
        told   = {column["name"]: column["holds"] for column in listed} | self.joined
        return str(
            Table(
                headers = ["Column", "Holds", *(["Filled From"] if filled else [])],
                rows    = [
                    [
                        f"`{column['name']}`",
                        f"*{Table.cell(told[column['name']])}*",
                        *([column["filled"]] if filled else [])
                    ]
                    for column in listed
                ]
            )
        )


class Identity(BaseModel, extra="forbid", frozen=True):
    """
    The identity page, whose tables each read one part of the palette,
    handed out as one region apiece so the page's prose sits between them.
    """

    prefix: ClassVar[str] = "identity-"
    """
    What the name of each region the page carries opens with.
    """

    faces   : Faces   = Field(default_factory=Faces)
    page    : Path    = Path("docs/pages/identity/index.md")
    palette : Palette = Field(default_factory=Palette.shipped)
    title   : Title   = Field(default_factory=Title.measured)

    def colors(self) -> str:
        """
        Renders the palette as two tables, each declared color beside what
        it is for, then each ramp step beside the CSS that mixes it.
        """
        return "\n\n".join(
            [
                self.tabled(cells=self.purposes(), header="Purpose"),
                self.tabled(
                    cells = {
                        token: f"`{mix}`"
                        for token, mix in self.palette.expressions.items()
                    },
                    header = "Mix"
                )
            ]
        )

    def emblems(self) -> str:
        """
        Renders the table of marks, each row naming the file, what it draws,
        where it appears, and the colors its fills take.
        """
        return str(
            Table(
                headers = ["Mark", "Carries", "Appears On", "Colors"],
                rows    = [
                    [
                        f"`{path}`",
                        emblem.carries,
                        f"*{emblem.surface}*",
                        ", ".join(map(self.palette.written, emblem.colors))
                    ]
                    for path, emblem in self.palette.emblems.items()
                ]
            )
        )

    def lengths(self) -> str:
        """
        Renders the lengths the title is built from as a list, each naming
        the length and its value in bold ahead of the sentence saying what
        it measures.
        """
        return "\n".join(
            f"- **{reading.label}, {reading.value} units.** {reading.says}"
            for reading in self.title.readings
        )

    def purposes(self) -> dict[str, str]:
        """
        Writes what each declared color is for as its cell, in the order the
        palette's groups set the colors out.
        """
        purposes = self.palette.purposes
        return {
            name: f"*{purposes[name]}*"
            for group in self.palette.groups
            for name in group.colors
        }

    def regions(self) -> list[Region]:
        """
        Builds one region per widget the site sets on the page, each holding
        the tables the widget stands over.

        Returns:
            Those regions, each rendering its own tables.
        """
        return Region.each(
            self.page,
            self.prefix,
            {
                "emblems" : self.emblems,
                "faces"   : self.typefaces,
                "palette" : self.colors,
                "roles"   : self.roles,
                "series"  : self.series,
                "title"   : self.lengths
            }
        )

    def roles(self) -> str:
        """
        Renders the table of roles, each row naming the role, what it
        colors, and the color it takes under the light and the dark scheme,
        with a translucent role written as the share of its color each
        scheme lays over the ground, in the order and with the meanings
        `Palette.meanings` gives.
        """
        palette = self.palette
        every   = palette.roles.every
        return str(
            Table(
                headers = ["Role", "Meaning", "Light", "Dark"],
                rows    = [
                    [
                        f"`{meaning.role}`",
                        f"*{Table.cell(meaning.says)}*",
                        *every[meaning.role].written(palette)
                    ]
                    for meaning in palette.meanings
                ]
            )
        )

    def series(self) -> str:
        """
        Renders the order a chart takes its series colors in, as a numbered
        list naming each hue beside its token and its hex.
        """
        return "\n".join(
            f"{number}. {self.palette.names[name]} {self.palette.written(name)}"
            for number, name in enumerate(self.palette.series, start=1)
        )

    def tabled(self, cells: dict[str, str], header: str) -> str:
        """
        Renders one table of colors, each row naming the color's token, its
        hex, and its name beside the cell `cells` holds for it.

        Args:
            cells  : The last column's cell for each color, under the token
                     the palette files the color by.
            header : What the last column holds.
        """
        return str(
            Table(
                headers = ["Token", "Hex", "Name", header],
                rows    = [
                    [
                        f"`{token}`",
                        f"`{self.palette.colors[token]}`",
                        self.palette.names[token],
                        cell
                    ]
                    for token, cell in cells.items()
                ]
            )
        )

    def typefaces(self) -> str:
        """
        Renders the table of faces, each row naming the face beside the page
        that shows it whole, what it sets, and the Fontsource package the
        site loads it from, in the order `Faces.order` sets them out.
        """
        return str(
            Table(
                headers = ["Face", "Sets", "Site Package"],
                rows    = [
                    [
                        f"[{face.family}]({face.specimen})",
                        f"*{face.sets}*",
                        f"[`{face.package}`]({face.listing})"
                    ]
                    for face in self.faces.ordered
                ]
            )
        )


class Record(BaseModel, extra="forbid", frozen=True):
    """
    One service record a page documents, read through the JSON Schema its
    model writes.
    """

    model: type[BaseModel]

    @property
    def fields(self) -> dict[str, str]:
        """
        Names the type each field holds, under the field's own name.
        """
        return {name: field.kind for name, field in self.properties.items()}

    @cached_property
    def properties(self) -> dict[str, Attribute]:
        """
        Reads each field the model declares, under the name the package
        gives it.
        """
        return {
            name: Attribute(declared=field)
            for name, field in self.model.model_json_schema(by_alias=False)[
                "properties"
            ].items()
        }

    @property
    def section(self) -> str:
        """
        Writes the record's section of the records page, made of:

        - A heading naming the record
        - An opening sentence taken from the model's docstring
        - A table naming each field, the type it holds, and what it means
        """
        return "\n\n".join(
            [
                f"{'#' * 3} `{self.model.__name__}`",
                DeclaredStep.summarized(self.model.__doc__) + ".",
                str(
                    Table(
                        headers = ["Field", "Holds", "Meaning"],
                        rows    = [
                            [f"`{name}`", field.kind, f"*{field.description}*"]
                            for name, field in self.properties.items()
                        ]
                    )
                )
            ]
        )


class Records(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every service record the site documents, the gauge services' records
    first, each module's in the alphabetical order `inspect.getmembers`
    lists them in.
    """

    records: list[Record]
    """
    Each record the records page sets out.
    """

    page: Path = Path("docs/pages/data/records.md")
    """
    The page that sets the records out.
    """

    @property
    def sections(self) -> str:
        """
        Writes one section per record, the region the records page carries.
        """
        return "\n\n".join(record.section for record in self.records)

    @classmethod
    def documented(cls) -> Self:
        """
        Gathers each record that reads a service's response, in
        `tidemark.sources.gauges.schemas`, `tidemark.sources.swot.schemas`,
        and `tidemark.sources.swot.aviso`, that carries fields and that no
        other record extends.
        """
        return cls(
            records = [
                Record(model=model)
                for module in (gauges, swot, aviso)
                for _, model in getmembers(module, isclass)
                if issubclass(model, Retrieved)
                and model.__module__ == module.__name__
                and model.model_fields
                and not model.__subclasses__()
            ]
        )
