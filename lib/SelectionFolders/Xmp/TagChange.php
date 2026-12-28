<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** Tags added to and removed from a picture. */
final readonly class TagChange {
	/**
	 * @param list<string> $added
	 * @param list<string> $removed
	 */
	public function __construct(
		public array $added,
		public array $removed,
	) {
	}
}
