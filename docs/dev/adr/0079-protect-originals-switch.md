# 0079 – A switch that protects the originals from trash and move

- Status: accepted
- Date: 2026-12-05
- Extends: [0013](0013-trash-endpoint-and-pair-atomicity.md), [0018](0018-move-endpoint-and-pair-atomicity.md),
  [0052](0052-one-error-body-and-one-cursor-convention.md)

## Context

An operator may run honeycomb only to rate and write XMP and needs a hard guarantee that it never
trashes, deletes or moves a photo or RAW file. Today every logged-in user can call
`POST /api/v1/trash`, `POST /api/v1/move` and the Immich write with a trash, and a client-set
`permanent` or `replace.permanent` deletes for good. Hiding the actions in the browser is no
guarantee; the server has to refuse (arch review H02a).

## Decision

- **One app config value.** App `honeycomb`, key `protect_originals`, values `yes` and `no`,
  default `no` (the behaviour before this ADR). An admin sets it with
  `occ config:app:set honeycomb protect_originals --value=yes`; there is no UI to set it and no
  per-user value.
- **One reader.** `OriginalsGuard` (`lib/Service/Safety/`) holds the key and both values as
  constants and is the only class that reads the key. `isOn()` is true only for `yes`; any other
  value or a missing key is off. A value that cannot be read fails closed: on, with one logged
  error per request (the guard reads once per request). `refuse()` throws
  `OriginalsProtectedException` while the switch is on.
- **Refused whole, before anything is touched.** While it is on, `TrashService::trash()` (right
  after the request is parsed), `MoveService::move()` (also when every file stays at its path) and
  `ImmichWrite::write()` for a block in which at least one asset asks for a trash refuse the whole
  request before a file, row or remote asset is touched.
- **Still allowed.** Sidecar writes, flags, tags, folder creation, the move probe
  `POST /api/v1/move/targets` (it only reads), an Immich block without a trash (favourite, rating,
  archive, restore) and `POST /api/v1/sidecars/orphaned/trash`, which trashes only `.xmp` files
  without a photo.
- **Wire form.** `ApiError::Protected`, `{"error": "protected"}` with status `403` (APP-004.8).
- **The page knows.** `PageController::index()` hands `protectOriginals` to the template beside
  `admin`, as `data-protect-originals` on the app element. Hiding the actions is a follow-up.

## Consequences

- An operator gets the guarantee from the server, whatever the browser sends.
- Until the follow-up hides the actions, a user who tries to delete or move sees the request fail.
- The e2e server turns off Nextcloud's 3-second local app config cache (`cache_app_config`), so a
  value a test sets through `occ` reaches the web process at once.
