# 0132 – The release text lives in whatsnew.md, one section per version

- Status: accepted
- Date: 2026-12-27

## Context

After an update each person shall see once what is new. The text must be reviewed with the change
that causes it, and a release must not miss it. `CHANGELOG.md` is written by release-please in the
words of the commits, not of the people who use the app.

## Decision

- One file, `whatsnew.md` at the repository root, holds the text; its format and rules are
  [APP-007](../specs/app/APP-007-whats-new.md). A version is a plain heading.
- One reader, `src/whatsnew/whatsnew.ts`, serves the app and the check. It imports nothing, so plain
  `node` runs it.
- The check reads only the tree. Nothing is fetched at run time.

## Alternatives

- **Catalogue keys:** a key per release grows without end.
- **JSON:** reviewed worse than prose in a pull request.
- **A version stamped by release-please:** restamped on the next release without news, so old text
  would show as new.
- **A second reader in shell for the check:** two grammars that drift apart.

## Consequences

- A pull request that changes what a person sees adds or rewrites a point.
- A release with Features and no section is refused, until a `docs(whatsnew):` pull request adds it.
- The check asks `node` to strip the types (`--experimental-strip-types`), so it runs on every
  version `package.json` allows.
