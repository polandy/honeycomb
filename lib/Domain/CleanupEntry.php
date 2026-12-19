<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One file a duplicates cleanup moved to the trash bin, with the copy it belongs to and the folder it came from (DUPLICATES-006, ADR 0122). */
final readonly class CleanupEntry {
	/**
	 * @param int $leadId the lead file of the copy, which groups a copy's files
	 * @param string $folder the folder's path below the user's files
	 * @param int $id the row id, 0 before it is stored
	 */
	public function __construct(
		public string $runId,
		public int $leadId,
		public int $fileId,
		public int $folderId,
		public string $folder,
		public int $bytes,
		public int $recordedAt,
		public CleanupState $state = CleanupState::Trashed,
		public int $id = 0,
	) {
	}
}
