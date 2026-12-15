<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyFileReason;
use OCP\Files\File;

/** The names a photo's copies take, the files they replace, or why the photo is left (MOVE-006.9–.12). */
final readonly class NamePlan {
	/**
	 * @param array<int|string, string> $names by the key of each file
	 * @param array<int|string, File> $replace the files a copy replaces, by key
	 * @param array<int|string, bool> $forGood whether a replaced file is deleted for good, by key
	 * @param array<int|string, CopyFileReason> $refusals why the photo is left, by key
	 * @param bool $skip whether the refusals skip the photo rather than fail it
	 */
	public function __construct(
		public array $names,
		public array $replace = [],
		public array $forGood = [],
		public array $refusals = [],
		public bool $skip = false,
	) {
	}
}
