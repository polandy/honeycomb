<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/**
 * The album list of a connection: pages of its albums, the most recently modified in Immich first,
 * ties by album id (IMMICH-005.1 to .3, .20).
 * @psalm-type Album = array{albumId: string, name: string, shared: bool, owned: bool, updatedAt: string, coverAssetId: ?string}
 */
final class ImmichAlbums {
	private const int DEFAULT_SIZE = 50;
	private const int MAX_SIZE = 100;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private AlbumCursors $cursors,
	) {
	}

	/**
	 * One page of at most `size` albums after the cursor; a bad size or cursor asks nothing of Immich.
	 * @return array{albums: list<Album>, nextCursor: ?string}
	 */
	public function page(Connection $connection, mixed $cursor, mixed $size): array {
		$limit = $size === null ? self::DEFAULT_SIZE : (is_int($size) ? $size : 0);
		if ($limit < 1 || $limit > self::MAX_SIZE) {
			throw new ImmichException(ImmichError::Request);
		}
		$after = $cursor === null ? null : $this->cursors->open($cursor, $connection->id);
		$owned = array_flip(array_column($this->client->albumList($connection, true), 'albumId'));
		$albums = $this->client->albumList($connection, false);
		usort($albums, static fn (array $a, array $b): int => [$b['at'], $a['albumId']] <=> [$a['at'], $b['albumId']]);
		if ($after !== null) {
			$albums = array_values(array_filter($albums, static fn (array $album): bool => $album['at'] < $after['updatedAt'] || ($album['at'] === $after['updatedAt'] && $album['albumId'] > $after['albumId'])));
		}
		$page = array_slice($albums, 0, $limit);
		$last = end($page);
		$next = count($albums) > $limit && $last !== false ? $this->cursors->issue($connection->id, $last['at'], $last['albumId']) : null;
		return [
			'albums' => array_map(static fn (array $album): array => ['albumId' => $album['albumId'], 'name' => $album['name'], 'shared' => $album['shared'], 'owned' => isset($owned[$album['albumId']]), 'updatedAt' => $album['updatedAt'], 'coverAssetId' => $album['coverAssetId']], $page),
			'nextCursor' => $next,
		];
	}

}
