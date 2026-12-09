<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

use OCP\Constants;

/** A folder the search walks: its file cache id, path below the user's files and the user's permissions on it, or why it cannot be read (SEARCH-004). */
final readonly class SearchFolder {
	public const string UNAVAILABLE = 'unavailable';
	public const string NOT_READABLE = 'not-readable';

	/** @param ?string $unreadable `unavailable` or `not-readable`, null for a folder to read */
	public function __construct(
		public int $id,
		public string $path,
		public ?string $unreadable = null,
		public int $permissions = Constants::PERMISSION_ALL,
	) {
	}
}
