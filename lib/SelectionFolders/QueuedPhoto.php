<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** One photo of a tag run, fixed when the run starts: which tags to add, or to take off (ADR 0134). */
final readonly class QueuedPhoto {
	/**
	 * @param list<string> $tags
	 * @param int $id its row, 0 before it is stored
	 */
	public function __construct(
		public int $folderId,
		public int $fileId,
		public array $tags,
		public int $id = 0,
	) {
	}
}
