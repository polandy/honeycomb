<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Search;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\SearchPosition;
use OCP\Security\ICrypto;

/** Signed search cursors: the position of the walk bound to the query and scope it was made for (SEARCH-004, ADR 0052). */
final class SearchCursors {
	private const string SEPARATOR = '.';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ICrypto $crypto,
	) {
	}

	/** The cursor of `$position` for the run with `$fingerprint`. */
	public function issue(SearchPosition $position, string $fingerprint): string {
		$payload = json_encode(['f' => $fingerprint, 'r' => $position->root, 'p' => $position->folder, 'a' => $position->after], JSON_THROW_ON_ERROR);
		$encoded = rtrim(strtr(base64_encode($payload), '+/', '-_'), '=');
		return $encoded . self::SEPARATOR . $this->signature($encoded);
	}

	/**
	 * The position `$cursor` holds.
	 * @throws InvalidRequestException with `bad-cursor` for a cursor this route did not sign or one of another query or scope
	 */
	public function open(string $cursor, string $fingerprint): SearchPosition {
		$parts = explode(self::SEPARATOR, $cursor);
		if (count($parts) !== 2 || $parts[0] === '' || !hash_equals($this->signature($parts[0]), $parts[1])) {
			throw self::bad('the cursor is not signed by this route');
		}
		try {
			/** @var mixed $payload */
			$payload = json_decode((string)base64_decode(strtr($parts[0], '-_', '+/'), true), true, 4, JSON_THROW_ON_ERROR);
		} catch (\JsonException $e) {
			throw self::bad('the cursor is no JSON', $e);
		}
		if (!is_array($payload) || ($payload['f'] ?? null) !== $fingerprint) {
			throw self::bad('the cursor was made for another query or scope');
		}
		/** @var mixed $root */
		$root = $payload['r'] ?? null;
		/** @var mixed $folder */
		$folder = $payload['p'] ?? null;
		/** @var mixed $after */
		$after = $payload['a'] ?? null;
		if (!is_int($root) || $root < 0 || ($folder !== null && !is_string($folder)) || !is_string($after)) {
			throw self::bad('the cursor holds no position');
		}
		return new SearchPosition($root, $folder, $after);
	}

	private static function bad(string $detail, ?\Throwable $previous = null): InvalidRequestException {
		return InvalidRequestException::because(Reason::BadCursor, $detail, $previous);
	}

	/** The HMAC in hex: `calculateHMAC` answers raw bytes, which no JSON answer can carry. */
	private function signature(string $encoded): string {
		return bin2hex($this->crypto->calculateHMAC($encoded));
	}
}
