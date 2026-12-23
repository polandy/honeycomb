# CI images

CI must not fail because Docker Hub does not answer. On 2026-12-16 every Docker Hub pull on the
GitHub-hosted runners answered `401 Unauthorized` (the runner's own credentials, not ours) and
the e2e shards, the package install and the XMP interop went red with no code cause.

## How an image is pulled

Every image is pinned by digest (`scripts/pins.sh`). A script never runs `docker pull`, or a
`docker run` that pulls, on its own: it asks `image_resolve` (`scripts/image-registry.sh`) for the
reference to run.

1. An image already in the local Docker store is used as is.
2. Otherwise it is pulled **by the same digest** from each registry in `IMAGE_MIRRORS` (default
   `mirror.gcr.io`, Google's pull-through cache of Docker Hub). The digest makes the copy
   identical, so a mirror cannot serve other content.
3. Only when no mirror serves it, Docker Hub is the fallback.

Each pull is bounded by `IMAGE_PULL_SECONDS` (120). The Actions cache of saved images
(`scripts/e2e-image.sh`, `database-image.sh`, `xmp-interop.sh`) stays in front of this: a cold
cache, the first run after a pin change, is the only run that pulls. The `reuse` job runs
`uvx --from reuse==<version>` (PyPI) and needs no image. `scripts/php.sh` pulls the composer
image only on a machine without PHP.

`mirror.gcr.io` caches images that were pulled through it; an image it does not hold falls back
to Docker Hub. An image of another registry (`ghcr.io/...`) has no mirror path and needs none.

## The guard

`scripts/image-mirrors.sh` (CI job `conventions`, `scripts/verify.sh`, `scripts/mirror.sh`) fails
when:

- a `*_IMAGE=` constant in `scripts/` is named by no script that calls `image_resolve`;
- a workflow uses `container:`, `image:` or `uses: docker://`, which cannot go through the helper;
- a Dockerfile `FROM` is not a build `ARG` the caller resolves first.

`scripts/test-image-mirrors.sh` is its table test and also covers the mirror order.

## Add an image

1. Define `NAME_IMAGE=repo:tag@sha256:<digest>` in a script.
2. Run it through `image_resolve "$NAME_IMAGE"` (source `scripts/image-registry.sh`) and use the
   printed reference in `docker run` or as a build `ARG`.
3. A job that runs it on every CI run saves it with `docker save` into an Actions cache, like
   `scripts/e2e-image.sh`.
4. `scripts/image-mirrors.sh` is green.

## Deleting a user in an e2e spec

`deleteUser` (`tests/e2e/server.ts`) waits until the server has answered every open request, then runs
`occ user:delete`; `scripts/e2e-user-delete.sh` (job `conventions`) names any other caller
([coding standards](03-coding-standards.md)).
