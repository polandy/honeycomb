# Server-side sidecar catch-up: evaluation

Review 2026-12-02 F4, owner decision 3. Evaluation only; nothing is implemented.

## Problem

Decisions reach the sidecars from the browser (ADR 0032, ADR 0056). If the page is gone before a
write left (crash, killed tab, offline), the database holds the decision and the sidecar lags
until a tab writes it again. `keepalive` saves narrow the window but cannot close it.

## Option: a background job writes the lagging sidecars

The job would find rows whose XMP cache ETag differs from the decision, merge the decision into
the sidecar and write it through `OCP\Files`, as `sidecars` PUT does.

**Port the XMP logic to PHP.** The merge (`src/logic/xmp*`, precedence, fields, namespace and
unknown-property preservation, the 1 MiB and DOCTYPE refusals) is TypeScript with the test
vectors of `docs/dev/06-xmp-interop.md`. A PHP port means a second implementation that must stay
byte-compatible with it: every mapping change lands twice, and `scripts/xmp-interop.sh` would have
to prove both against the same vectors. Cost: about the size of the TypeScript module plus a vector
runner; ongoing: drift risk, against the "thin backend" rule (ADR 0006).

**Run the TypeScript from PHP (Node).** The job shells out to a Node script that bundles the same
modules. One implementation, but Nextcloud servers do not ship Node; it needs an admin-installed
runtime, a process boundary in cron, and raises the Docker/NixOS install burden for every user to
fix a rare loss. Not acceptable as a requirement; at most an opt-in.

## Comparison

| | PHP port | Node from PHP |
|---|---|---|
| Implementations | 2, must match | 1 |
| Install burden | none | Node on every server |
| Failure surface | drift | process, paths, sandbox |
| Reuses interop vectors | yes, both sides | yes |

## Recommendation

Do not build it now. The database is the record of the decision (ADR 0056), a lagging sidecar
heals on the next visit by its ETag, and keepalive saves cover the usual page hide. Revisit if
lost writes show up in practice. If built, take the PHP port, driven by the shared vectors, and
add a `check` that the two agree.
