<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** One row of the classifier table: the file names it matches and the kind it gives (IMMICH-006). */
final readonly class KindRule {
	/**
	 * @param string $name stored with the kind and shown to the user
	 * @param non-empty-string $pattern a regular expression over the original file name
	 * @param bool $withoutCamera whether it matches only an asset with no camera make or model
	 */
	public function __construct(
		public string $name,
		public AssetKind $kind,
		public string $pattern,
		public bool $withoutCamera,
	) {
	}

	/** Whether the rule matches an asset of the name. */
	public function matches(string $fileName, bool $hasCamera): bool {
		return !($this->withoutCamera && $hasCamera) && preg_match($this->pattern, $fileName) === 1;
	}
}
