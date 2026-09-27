"""
Holds what `docs:render` reads off the package to document it, meaning
each service record `tidemark.gauges.schemas` reads a response through, the
columns of the station table, and the palette. The records fill the records
page and the file the front page reads, the columns fill the table on the
stations page, and the palette fills the tables of the identity page.
"""

from functools      import cached_property, partial
from inspect        import getmembers, isclass
from pandera.polars import DataFrameModel
from pathlib        import Path
from pydantic       import BaseModel, Field
from typing         import Self

from tidemark.docs.targets     import Region, Table
from tidemark.gauges           import schemas
from tidemark.identity.schemas import Color, Pair, Palette, Role, Roles
from tidemark.pipeline.schemas import DeclaredStep


class Attribute(BaseModel, extra="forbid", frozen=True):
    """
    One field of a record, as the JSON Schema Pydantic writes for it
    describes the field.
    """

    declared: dict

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
        as the record it names, a union as its alternatives, and an array as
        a list of whatever it holds.
        """
        named = {
            "boolean" : "true or false",
            "integer" : "whole number",
            "null"    : "empty",
            "number"  : "number",
            "string"  : "text"
        }
        if reference := self.declared.get("$ref"):
            return f"`{reference.rpartition('/')[2]}`"
        if alternatives := self.declared.get("anyOf"):
            return " or ".join(
                Attribute(declared=alternative).kind for alternative in alternatives
            )
        if self.declared.get("type") == "array":
            return f"list of {Attribute(declared=self.declared['items']).kind}"
        return self.declared.get("format") or named[self.declared["type"]]


class Columns(BaseModel, extra="forbid", frozen=True):
    """
    The columns of a table the package writes, in the order the frame
    schema's `columns` lists them, the key first, each carrying the service
    that fills it.
    """

    model: type[DataFrameModel]

    @property
    def table(self) -> str:
        """
        Writes one row per column, naming what it holds and the service that
        fills it.
        """
        declared = self.model.to_schema().columns
        return str(
            Table(
                headers = ["Column", "Holds", "Filled From"],
                rows    = [
                    [
                        f"`{name}`",
                        f"*{Table.cell(declared[name].description)}*",
                        declared[name].metadata["source"]
                    ]
                    for name in self.model.columns()
                ]
            )
        )


class Identity(BaseModel, extra="forbid", frozen=True):
    """
    The identity page, whose tables each read one part of the palette,
    handed out as one region apiece so the page's prose sits between them.
    """

    page    : Path
    palette : Palette = Field(default_factory=Palette.shipped)

    def declared(self, colors: dict[str, Color]) -> str:
        """
        Renders one table of declared colors, each row naming the color's
        token, its hex, its name, and what it is for.

        Args:
            colors: The colors the table holds, under the name each is filed
                    by.
        """
        return str(
            Table(
                headers = ["Token", "Hex", "Name", "Purpose"],
                rows    = [
                    [
                        f"`{key}`",
                        f"`{color.hex}`",
                        self.palette.names[key],
                        f"*{color.purpose}*"
                    ]
                    for key, color in colors.items()
                ]
            )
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

    def ramps(self) -> str:
        """
        Renders the table of ramp steps, each row naming the step's token,
        its hex, its name, and the CSS that derives it from its color.
        """
        return str(
            Table(
                headers = ["Token", "Hex", "Name", "Mix"],
                rows    = [
                    [
                        f"`{token}`",
                        f"`{self.palette.colors[token]}`",
                        self.palette.names[token],
                        f"`{expression}`"
                    ]
                    for token, expression in self.palette.expressions.items()
                ]
            )
        )

    def regions(self) -> list[Region]:
        """
        Builds one region per table the page carries.

        Returns:
            Those regions, each rendering its own table.
        """
        tables = {
            "emblems"  : self.emblems,
            "hues"     : partial(
                self.declared,
                self.palette.hues | self.palette.labels
            ),
            "neutrals" : partial(self.declared, self.palette.neutrals),
            "ramps"    : self.ramps,
            "roles"    : self.roles,
            "series"   : self.series,
            "shown"    : partial(self.steps, self.palette.roles.shown),
            "text"     : partial(self.steps, self.palette.roles.text)
        }
        return [
            Region(name=f"identity-{name}", page=self.page, rendered=rendered)
            for name, rendered in tables.items()
        ]

    def roles(self) -> str:
        """
        Renders the table of roles, each row naming the role, what it
        colors, and the color it takes under the light and the dark scheme,
        with the rule written as the share of its color each scheme lays
        over the ground.
        """
        return str(
            Table(
                headers = ["Role", "Meaning", "Light", "Dark"],
                rows    = [
                    [
                        f"`{name}`",
                        f"*{Table.cell(Roles.model_fields[name].description)}*",
                        *role.written(self.palette)
                    ]
                    for name, role in self.palette.roles
                    if isinstance(role, Role)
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

    def steps(self, pairs: dict[str, Pair]) -> str:
        """
        Renders one table of the steps a set of colors takes, each row
        naming the color beside the step it takes under the light and the
        dark scheme.

        Args:
            pairs: The step of each color under each scheme, filed under
                   the color.
        """
        return str(
            Table(
                headers = ["Color", "Light", "Dark"],
                rows    = [
                    [f"`{color}`", *pair.written(self.palette)]
                    for color, pair in pairs.items()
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


class Records(BaseModel, extra="forbid", frozen=True):
    """
    Every service record the site documents, in the alphabetical order
    `inspect.getmembers` lists them in.
    """

    records: list[Record]

    @property
    def fields(self) -> dict[str, dict[str, str]]:
        """
        Names each record's fields beside the type each holds, which
        `docs:render` writes to the JSON file the front page reads.
        """
        return {record.model.__name__: record.fields for record in self.records}

    @property
    def sections(self) -> str:
        """
        Writes one section per record, the region the records page carries.
        """
        return "\n\n".join(record.section for record in self.records)

    @classmethod
    def documented(cls) -> Self:
        """
        Gathers each record in `tidemark.gauges.schemas` that carries fields
        and that no other record extends.
        """
        return cls(
            records = [
                Record(model=model)
                for _, model in getmembers(schemas, isclass)
                if issubclass(model, BaseModel)
                and model.__module__ == schemas.__name__
                and model.model_fields
                and not model.__subclasses__()
            ]
        )
