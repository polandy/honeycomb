<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCP\AppFramework\Utility\ITimeFactory;

/** The user's own Done status of an Immich album, kept in honeycomb's table and never written to Immich (IMMICH-005.12 to .19). */
final class ImmichAlbumDone {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichCounts $counts,
		private AlbumDoneStore $store,
		private ITimeFactory $time,
	) {
	}

	/**
	 * Marks the album done with the assets it holds now, or with `$assets` the user saw when given, which asks Immich nothing.
	 * @return array{at: int, assets: int}
	 */
	public function mark(Connection $connection, mixed $albumId, mixed $assets): array {
		$id = $this->albumId($albumId);
		if ($assets !== null && (!is_int($assets) || $assets < 0)) {
			throw new ImmichException(ImmichError::Request);
		}
		$done = new AlbumDone($this->time->getTime(), $assets ?? $this->counts->summary($connection, $id)['assetCount']);
		$this->store->put($connection->user, $connection->id, $id, $done);
		return $done->toArray();
	}

	/** Removes the status, also of an album never marked or no longer in Immich (IMMICH-005.14, .17). */
	public function reopen(Connection $connection, mixed $albumId): void {
		$this->store->remove($connection->user, $connection->id, $this->albumId($albumId));
	}

	/**
	 * The album's summary with the user's Done status, null when open (IMMICH-005.15).
	 * @return array{assetCount: int, picked: int, rejected: int, undecided: int, newestAt: ?int, done: ?array{at: int, assets: int}}
	 */
	public function summary(Connection $connection, mixed $albumId): array {
		$id = $this->albumId($albumId);
		$summary = $this->counts->summary($connection, $id);
		$done = $this->store->find($connection->user, $connection->id, [$id])[$id] ?? null;
		return [...$summary, 'done' => $done?->toArray()];
	}

	/**
	 * How many albums the connection holds and how many of them the user marked done (IMMICH-005.19).
	 * @return array{done: int, albums: int}
	 */
	public function tally(Connection $connection): array {
		$listed = array_column($this->client->albumList($connection, false), 'albumId');
		$done = array_intersect($this->store->doneAlbumIds($connection->user, $connection->id), $listed);
		return ['done' => count($done), 'albums' => count($listed)];
	}

	private function albumId(mixed $albumId): string {
		$filters = new ListingFilters([], $albumId);
		return $filters->albumId ?? throw new ImmichException(ImmichError::Request);
	}
}
