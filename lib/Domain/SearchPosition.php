<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Where a search run goes on: the scope's root by index, the folder and the last file name read in it (SEARCH-004). */
final readonly class SearchPosition {
	/**
	 * @param ?string $folder the folder to go on at, below the user's files; null for the root's first folder
	 * @param string $after the last name read in `$folder`, `''` for its start
	 */
	public function __construct(
		public int $root,
		public ?string $folder = null,
		public string $after = '',
	) {
	}
}
