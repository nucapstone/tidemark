"""
Holds what `docs:render` reads off the package to document it, meaning each
service record `tidemark.gauges.schemas` reads a response through and the
columns of the station table. The records fill the records page and the file
the front page reads, and the columns fill the table on the stations page.
"""

from functools      import cached_property
from inspect        import getmembers, isclass
from pandera.polars import DataFrameModel
from pydantic       import BaseModel
from typing         import Self

from tidemark.docs.targets     import Table
from tidemark.gauges           import schemas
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
