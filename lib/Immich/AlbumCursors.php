<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCP\Security\ICrypto;

/** Signed album list cursors: the last album shown, by its last modified time and id, bound to the connection (IMMICH-005.1, .3). */
final class AlbumCursors {
	private const string SEPARATOR = '.';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ICrypto $crypto,
	) {
	}

	/** The cursor of the page after the album last modified at `updatedAt` (milliseconds) with the id `albumId`. */
	public function issue(string $connectionId, int $updatedAt, string $albumId): string {
		$encoded = rtrim(strtr(base64_encode(json_encode(['c' => $connectionId, 'u' => $updatedAt, 'a' => $albumId], JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
		return $encoded . self::SEPARATOR . bin2hex($this->crypto->calculateHMAC($encoded));
	}

	/**
	 * The last album shown; a forged cursor or one of another connection is a bad request.
	 * @return array{updatedAt: int, albumId: string}
	 */
	public function open(mixed $cursor, string $connectionId): array {
		$parts = is_string($cursor) ? explode(self::SEPARATOR, $cursor) : [];
		if (count($parts) !== 2 || $parts[0] === '' || !hash_equals(bin2hex($this->crypto->calculateHMAC($parts[0])), $parts[1])) {
			throw new ImmichException(ImmichError::Request);
		}
		try {
			/** @var mixed $payload */
			$payload = json_decode((string)base64_decode(strtr($parts[0], '-_', '+/'), true), true, 2, JSON_THROW_ON_ERROR);
		} catch (\JsonException) {
			throw new ImmichException(ImmichError::Request);
		}
		$updatedAt = is_array($payload) ? $payload['u'] ?? null : null;
		$albumId = is_array($payload) ? $payload['a'] ?? null : null;
		if (!is_array($payload) || ($payload['c'] ?? null) !== $connectionId || !is_int($updatedAt) || !is_string($albumId)) {
			throw new ImmichException(ImmichError::Request);
		}
		return ['updatedAt' => $updatedAt, 'albumId' => $albumId];
	}
}
