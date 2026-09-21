# Reference

The pages in this section are for looking one thing up, a field a service returns, a parameter a subcommand takes, or a task the development loop runs, once the [Sources](../sources/index.md) section has told the story of where the data comes from. Every generated block on a page here is written by the package rather than by hand, in that `mise run docs:render` reads what the code declares and rewrites the block from it, so a page cannot describe a field, a parameter, or a task the code no longer carries.

| **Page** | **What It Answers** |
|---|---|
| [The Command Line](commands.md) | *Every `tidemark` subcommand, what it does, and what each of its parameters accepts* |
| [The Task Reference](tasks.md) | *Every `mise` task, its usage, its alias, and the tasks it waits on* |
| [The Service Records](records.md) | *What each service's response carries, and which of its fields the catalog reads* |
| [Inside the Station Catalog](../sources/stations.md#the-columns) | *What each column of the station table holds, and which service fills it* |
