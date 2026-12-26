<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\ReleasedFolders;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use Psr\Log\LoggerInterface;

/** The folders that release the duplicates lock: step 2 moved a copy out of them, and the last scan lists no copy in them that waits and left no hidden or denied photo out (SELFOLDERS-001.14, DUPLICATES-006.14). */
final readonly class ResolvedFolders implements ReleasedFolders {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
		private IRootFolder $rootFolder,
		private LibraryFiles $files,
		private LoggerInterface $logger,
	) {
	}

	#[\Override]
	public function released(string $userId): array {
		$trashed = $this->store->trashedFolders($userId);
		if ($trashed === []) {
			return [];
		}
		$scanned = array_map(static fn (FolderRow $folder): int => $folder->folderId, $this->store->folders($userId));
		$settled = array_diff(array_intersect($trashed, $scanned), $this->waiting($userId));
		$known = [];
		foreach ($settled === [] ? [] : $this->store->copies($userId) as $row) {
			$known[$row->fileId] = true;
		}
		return array_values(array_filter($settled, fn (int $folderId): bool => !$this->leftOut($userId, $folderId, $known)));
	}

	/**
	 * Whether the folder holds a hidden or denied photo the scan does not know, which may wait; true for a folder that cannot be read.
	 * @param array<int, true> $known the file ids the scan lists
	 */
	private function leftOut(string $userId, int $folderId, array $known): bool {
		try {
			$folder = $this->rootFolder->getUserFolder($userId)->getFirstNodeById($folderId);
			if (!$folder instanceof Folder) {
				return true;
			}
			$visible = [];
			foreach ($this->files->folders($folder) as $below) {
				$visible[$below->fileId] = true;
			}
			foreach ($this->files->everyPhotoBelow($folder) as $photo) {
				if (!isset($known[$photo['fileId']]) && (str_starts_with($photo['name'], '.') || !isset($visible[$photo['parent']]))) {
					return true;
				}
			}
			return false;
		} catch (\Throwable $failure) {
			$this->logger->warning('A selection folder could not be read, so its copies stay locked.', ['folderId' => $folderId, 'exception' => $failure]);
			return true;
		}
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
