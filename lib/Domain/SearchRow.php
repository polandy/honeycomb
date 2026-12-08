<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One listed file cache row of a searched folder (SEARCH-004). */
final readonly class SearchRow {
	public function __construct(
		public int $fileId,
		public int $parent,
		public string $name,
		public int $size,
		public int $mtime,
		public string $etag,
		public string $mime,
	) {
	}
}
