<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\ReleasedFolders;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use Psr\Log\LoggerInterface;

/** The folders that release the duplicates lock: step 2 moved a copy out of them, and the last scan knows every photo in them, with an original the user can be shown and no copy that waits (SELFOLDERS-001.14, DUPLICATES-006.14). */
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
		if ($settled === []) {
			return [];
		}
		$pictures = [];
		foreach ($this->store->copies($userId) as $row) {
			$pictures[$row->fileId] = $row->pictureId;
		}
		$pairs = [];
		foreach ($this->store->pairs($userId) as $pair) {
			$pairs[$pair->copyId] = $pair;
		}
		return array_values(array_filter($settled, fn (int $folderId): bool => !$this->inDoubt($userId, $folderId, $pictures, $pairs)));
	}

	/**
	 * Whether the folder holds a photo the scan does not know, or one without an original the user can be shown; true for a folder that cannot be read.
	 * @param array<int, int> $pictures the picture of each file the scan lists
	 * @param array<int, PairRow> $pairs by copy
	 */
	private function inDoubt(string $userId, int $folderId, array $pictures, array $pairs): bool {
		try {
			$home = $this->rootFolder->getUserFolder($userId);
			$folder = $home->getFirstNodeById($folderId);
			if (!$folder instanceof Folder) {
				return true;
			}
			$originals = [];
			foreach ($this->files->everyPhotoBelow($folder) as $fileId) {
				$pair = $pairs[$pictures[$fileId] ?? 0] ?? null;
				if ($pair === null || $pair->originals === []) {
					return true;
				}
				$originals += array_flip($pair->originals);
			}
			foreach (array_keys($originals) as $original) {
				if (!self::isShown($home, $original)) {
					return true;
				}
			}
			return false;
		} catch (\Throwable $failure) {
			$this->logger->warning('A selection folder could not be read, so its copies stay locked.', ['folderId' => $folderId, 'exception' => $failure]);
			return true;
		}
	}

	/** Whether the user can open the file, and neither it nor a folder above it is hidden. */
	private static function isShown(Folder $home, int $fileId): bool {
		$node = $home->getFirstNodeById($fileId);
		return $node instanceof File && $node->isReadable() && !str_contains($home->getRelativePath($node->getPath()) ?? '/.', '/.');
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
