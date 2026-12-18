<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The duplicate groups of one listing with the folders it scanned, each folder's pictures, the folder rules and kinds it used (DUPLICATES-008). */
final readonly class DuplicateLibrary {
	/**
	 * @param list<DuplicateGroup> $groups
	 * @param array<array-key, int> $folders the folder ids by path below the user's files
	 * @param array<array-key, int> $pictures the number of pictures by folder path, hashed or not
	 * @param array<int, FolderKind> $overrides the user's folder kinds by folder id
	 */
	public function __construct(
		public array $groups,
		public array $folders,
		public array $pictures,
		public FolderRules $rules = new FolderRules(),
		public array $overrides = [],
	) {
	}
}
