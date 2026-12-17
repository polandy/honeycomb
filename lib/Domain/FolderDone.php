<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** That a user marked a folder done, when, how many photos it had then and when its RAWs were kept; no user once theirs was deleted (FOLDERS-005.10, ADR 0114). */
final readonly class FolderDone {
	public function __construct(
		public int $fileId,
		public ?string $userId,
		public int $doneAt,
		public int $photos,
		public ?int $rawsKeptAt = null,
	) {
	}
}
