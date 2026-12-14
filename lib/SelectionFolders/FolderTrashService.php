<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\IUser;

/** *Remove empty folder…*: moves a scanned selection folder to the trash bin only while it holds nothing, checked right before (SELFOLDERS-006). */
final readonly class FolderTrashService {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
		private FolderTrasher $folders,
		private OriginalsGuard $originals,
	) {
	}

	/**
	 * Moves the empty folder to the trash bin and drops it from the scan.
	 * @return array{folderId: int}
	 * @throws \OCA\Honeycomb\Service\Safety\OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws FolderNotFoundException for a folder that is not a scanned selection folder of the user, or is gone
	 * @throws FolderNotEmptyException when anything is in it
	 * @throws TrashBinDisabledException when the trash bin would not keep it
	 * @throws FolderNotTrashedException when the move failed
	 */
	public function trash(IUser $user, int $folderId): array {
		$this->originals->refuse();
		$userId = $user->getUID();
		if (!$this->scanned($userId, $folderId)) {
			throw new FolderNotFoundException("No scanned selection folder $folderId");
		}
		$empty = $this->folders->isEmpty($user, $folderId);
		if ($empty === null) {
			throw new FolderNotFoundException("The folder $folderId is gone");
		}
		if (!$empty || $this->hasCopies($userId, $folderId)) {
			throw new FolderNotEmptyException("The folder $folderId is not empty");
		}
		$result = $this->folders->trash($user, $folderId);
		if ($result === TrashResult::NoTrashBin) {
			throw new TrashBinDisabledException('The trash bin would not keep the folder');
		}
		if ($result !== TrashResult::Trashed) {
			throw new FolderNotTrashedException($result);
		}
		$this->store->forgetFolder($userId, $folderId);
		return ['folderId' => $folderId];
	}

	/**
	 * The scanned folders of the user that are really empty now.
	 * @return list<int>
	 */
	public function empty(IUser $user): array {
		$userId = $user->getUID();
		$withCopies = array_flip(array_map(static fn (FileRow $row): int => (int)$row->folderId, array_filter($this->store->files($userId), static fn (FileRow $row): bool => $row->kind === FileRow::COPY)));
		$empty = [];
		foreach ($this->store->folders($userId) as $folder) {
			if ($folder->pass === FolderRow::DONE && !isset($withCopies[$folder->folderId]) && $this->folders->isEmpty($user, $folder->folderId) === true) {
				$empty[] = $folder->folderId;
			}
		}
		return $empty;
	}

	private function scanned(string $userId, int $folderId): bool {
		foreach ($this->store->folders($userId) as $folder) {
			if ($folder->folderId === $folderId) {
				return $folder->pass === FolderRow::DONE;
			}
		}
		return false;
	}

	private function hasCopies(string $userId, int $folderId): bool {
		return array_filter($this->store->files($userId), static fn (FileRow $row): bool => $row->kind === FileRow::COPY && $row->folderId === $folderId) !== [];
	}
}
