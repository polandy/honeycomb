<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Listing\Entry;
use OCA\Honeycomb\Service\Listing\EntryFactory;
use OCP\Files\File;
use OCP\IUser;

/** The entries of a pair's files, asked by id and answered only where the user can read them (SELFOLDERS-003.14). */
final class PairPhotos {
	/** The files and sidecars of one pair, with room to spare. */
	public const int MAX_FILES = 100;

	public function __construct(
		private UserPhotos $photos,
		private EntryFactory $entries,
	) {
	}

	/**
	 * A gone, foreign, unreadable or other file has no entry.
	 * @param array<array-key, mixed> $fileIds
	 * @return list<Entry>
	 */
	public function of(IUser $user, array $fileIds): array {
		$ids = FileIds::parse($fileIds, self::MAX_FILES);
		$userFolder = $this->photos->userFolder($user);
		$files = [];
		foreach ($ids as $fileId) {
			$file = $this->photos->listed($userFolder, $fileId);
			$path = $file === null || !$file->isReadable() ? null : $userFolder->getRelativePath($file->getPath());
			if ($file !== null && $path !== null) {
				$files[] = self::listed($file, $path);
			}
		}
		return $this->entries->create($files);
	}

	private static function listed(File $file, string $path): ListedFile {
		return new ListedFile($file->getId(), $path, (int)$file->getSize(), $file->getMTime(), $file->getEtag(), $file->getMimetype(), $file->getParent()->getPermissions(), false);
	}
}
