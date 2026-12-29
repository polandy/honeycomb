<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\PairingLists;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IUser;

/** Finds the files that make one picture with a file, from the rows and the pairing rule of the duplicates listing (LISTING-002). */
final class FolderPictures {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private LibraryFiles $library,
		private PairingLists $pairing,
	) {
	}

	/**
	 * The photos and sidecars of the picture of each file, the file itself first; a file the user does not reach is left out.
	 * @param list<int> $fileIds
	 * @return array<int, list<File>> by file id
	 * @throws \OCP\Files\NotFoundException
	 * @throws \OCP\DB\Exception
	 */
	public function of(IUser $user, Folder $userFolder, array $fileIds): array {
		$files = [];
		$folderIds = [];
		foreach ($fileIds as $fileId) {
			$file = $this->photos->listed($userFolder, $fileId);
			if ($file !== null) {
				$files[$fileId] = $file;
				$folderIds[] = $file->getParent()->getId();
			}
		}
		$members = $this->members($user, array_values(array_unique($folderIds)));
		$pictures = [];
		foreach ($files as $fileId => $file) {
			$others = array_diff($members[$fileId] ?? [], [$fileId]);
			$found = array_map(fn (int $other): ?File => $files[$other] ?? $this->photos->listed($userFolder, $other), $others);
			$pictures[$fileId] = [$file, ...array_values(array_filter($found))];
		}
		return $pictures;
	}

	/**
	 * @param list<int> $folderIds
	 * @return array<int, list<int>> the ids of a picture's files by the id of each of them
	 * @throws \OCP\DB\Exception
	 */
	private function members(IUser $user, array $folderIds): array {
		$paths = [];
		foreach ([...$this->library->hashFiles($folderIds), ...$this->library->sidecarFiles($folderIds)] as $row) {
			$paths[$row['fileId']] = '/' . $row['parent'] . '/' . $row['name'];
		}
		$members = [];
		foreach (PictureGroups::of($paths, $this->pairing->pairing($user->getUID()), null) as $picture) {
			$ids = [...$picture['members'], ...$picture['sidecars']];
			$members += array_fill_keys($ids, $ids);
		}
		return $members;
	}
}
