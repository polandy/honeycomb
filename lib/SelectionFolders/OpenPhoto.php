<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\Xmp\TagPlan;

/** A photo with its picture's sidecars as read right before a write. */
final readonly class OpenPhoto {
	/** @param list<int> $members the file ids of its picture */
	public function __construct(
		public int $fileId,
		public string $path,
		public int $folderId,
		public array $members,
		public TagPlan $plan,
	) {
	}
}
