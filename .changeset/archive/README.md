# Archive — consumed changesets (historical record)

Files here are **not** part of any release plan.

Changesets v3 reads `.changeset/*.md` **and** everything in
`.changeset/pre/` (the folder `changeset pre exit` tells you to review before
the final, non-prerelease version). An archived changeset must therefore not
sit under `pre/` if it references a package name that no longer exists in the
workspace — `changeset status` and `changeset version` both abort with
"Found changeset … which is not in the workspace", blocking every release run.

`pre/scheduler-remediation.md` was moved here verbatim during M009-S05's
release preflight (task 8): it targets `@bytemoney/sage-one`, the pre-rename
name deliberately preserved in it (commit `af9ad0e`), and its content was
already consumed into `CHANGELOG.md` under `0.2.0-next.0` by the
`bbe453b` "Version Packages (next)" run. The file is kept byte-identical as
the historical record; the current package name is
`@bytemoney/sage-one-accounting-api`.
