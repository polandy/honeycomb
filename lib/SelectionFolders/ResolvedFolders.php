<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\ReleasedFolders;

/** The folders that release the duplicates lock: step 2 moved a copy out of them, and the last scan lists no copy in them that waits (SELFOLDERS-001.14, DUPLICATES-006.14). */
final readonly class ResolvedFolders implements ReleasedFolders {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
	) {
	}

	#[\Override]
	public function released(string $userId): array {
		$trashed = $this->store->trashedFolders($userId);
		if ($trashed === []) {
			return [];
		}
		$scanned = array_map(static fn (FolderRow $folder): int => $folder->folderId, $this->store->folders($userId));
		return array_values(array_diff(array_intersect($trashed, $scanned), $this->waiting($userId)));
	}

	/** @return list<int> the folders with a copy that waits, one the scan has not matched yet included */
	private function waiting(string $userId): array {
		$settled = [];
		foreach ($this->store->pairs($userId) as $pair) {
			if ($pair->rule === null || $pair->excluded || $pair->notACopy) {
				$settled[$pair->copyId] = true;
			}
		}
		$waiting = [];
		foreach ($this->store->copies($userId) as $row) {
			if ($row->folderId !== null && $row->isPhoto() && !isset($settled[$row->pictureId])) {
				$waiting[$row->folderId] = true;
			}
		}
		return array_keys($waiting);
	}
}
