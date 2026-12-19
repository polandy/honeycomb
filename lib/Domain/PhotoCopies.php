<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The duplicate group of one photo, the same-size leads left unhashed, and the folder ids of its copies by path (DUPLICATES-009). */
final readonly class PhotoCopies {
	/**
	 * @param int $notChecked the same-size leads without a content hash that were not hashed on the spot
	 * @param array<string, int> $folders the folder id of each copy's folder, by path below the user's files
	 */
	public function __construct(
		public ?DuplicateGroup $group,
		public int $notChecked = 0,
		public array $folders = [],
	) {
	}
}
