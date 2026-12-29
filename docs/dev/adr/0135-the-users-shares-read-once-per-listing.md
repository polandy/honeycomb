<!--
SPDX-FileCopyrightText: 2026 honeycomb contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# 0135 – The user's shares are read once per listing

- Status: accepted
- Date: 2026-12-29
- Amends: [0090](0090-rejects-listing-across-library-folders.md) and
  [0115](0115-removable-raws-listing-and-raw-run.md) (how `shared` is found, not what it means)

## Context

The rejects listing and the removable-RAWs listing say per folder whether the user shares it. They
asked `IShareManager::getSharesInFolder` once per folder and per folder above it: with a reject in
each of 1,000 folders that was most of the listing's time. Nextcloud 35 refuses the variant of that
call that looks into subfolders.

## Decision

- **All shares at once.** `UserShares` asks `IShareManager::getSharesBy` once per share type, without
  a node, a limit or the validity check: that check deletes expired shares and hides others, while
  `getSharesInFolder` reports them all. `IFileAccess` then names the folder each shared file lies in,
  and `IMountManager` the folder of a mount the user shares on.
- **A failure is never "not shared".** Any exception fails the listing (500 `internal`, logged). The
  team provider answers a failure of `getSharesBy` with an empty list, so each provider is also
  asked once with `getSharesInFolder` for the user's top folder, which throws.
- **Providers of an unknown type.** `getSharesBy` reaches only the types Nextcloud knows. A provider
  an app registered for another type is found through `IProviderFactory` and asked per folder, as
  before.
- **Read last.** The shares are read after the folders, so a share made meanwhile counts. The
  removal itself does not look at shares, as before.

## Consequences

- The listing of 1,000 folders with a reject each takes 0.50 s instead of 1.6 s (SQLite, Nextcloud
  35.0.3, `LibraryFolderBenchTest`), so it needs no paging.
- A user with very many shares pays for all of them in every listing, also those outside its scope.
- Shares with a remote group now count too, and so does a received share inside the folder that the
  user shares on by mail, to a team or to another server; `getSharesInFolder` left them out.
- In a Team folder `getSharesInFolder` also reports the shares of the other members, which
  `getSharesBy` cannot. A library root is a folder of the user's own storage (ADR 0049), so no listed
  folder lies in one; when Team folders become roots, they must be asked per folder.
- A mail or federated share from before Nextcloud 9, stored without its initiator, whose file is gone
  fails the listing until it is deleted.
- Considered and rejected: a query on Nextcloud's share table (not a public API) and
  `IShareManager::getAllShares` (the shares of every user).
