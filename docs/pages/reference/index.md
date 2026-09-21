# Reference

The pages in this section are for looking one thing up, a field a service returns or a column a table carries, once the [Sources](../sources/index.md) section has told the story of where the data comes from. Every field and column table a page here carries is written by the package rather than by hand, in that `mise run docs:render` reads the declaration the code itself validates against and rewrites the table from it, so a page cannot describe a field the code no longer reads.

| **Page** | **What It Answers** |
|---|---|
| [The Command Line](commands.md) | *Every `tidemark` subcommand, what it does, and what each of its parameters accepts* |
| [The Task Reference](tasks.md) | *Every `mise` task, its usage, its alias, and the tasks it waits on* |
| [The Service Records](records.md) | *What each service's response carries, and which of its fields the catalog reads* |
| [Inside the Station Catalog](../sources/stations.md#the-columns) | *What each column of the station table holds, and which service fills it* |
