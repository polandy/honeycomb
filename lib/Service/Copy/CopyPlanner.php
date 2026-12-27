<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopySource;
use OCA\Honeycomb\Service\Files\ShareRights;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IUser;

/** The probe of a copy: may the user create in the target, does it fit, and which names does it hold already (MOVE-006.1). */
final class CopyPlanner {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private LibraryScope $library,
	) {
	}

	/**
	 * The probe's answer for the request.
	 * @return array{target: string, writable: bool, freeBytes: ?int, neededBytes: int, fits: bool, inLibrary: bool, existing: list<string>, notPermitted: int}
	 * @throws \OCA\Honeycomb\Domain\InvalidRequestException for a malformed request
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotFoundException for a missing target
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotReadableException for a target the user may not read
	 */
	public function plan(IUser $user, mixed $target, mixed $what, mixed $pictures): array {
		$request = CopyRequest::probe($target, $what, $pictures);
		$userFolder = $this->photos->userFolder($user);
		$folder = CopyTarget::resolve($userFolder, $request->target->absolute());
		['bytes' => $needed, 'names' => $names, 'notPermitted' => $notPermitted] = $this->sources($userFolder, $folder, $request);
		$free = self::freeBytes($folder);
		$existing = array_values(array_unique(array_filter($names, $folder->nodeExists(...))));
		sort($existing, SORT_STRING);
		return [
			'target' => $request->target->absolute(),
			'writable' => $folder->isCreatable(),
			'freeBytes' => $free,
			'neededBytes' => $needed,
			'fits' => $free === null || $needed <= $free,
			'inLibrary' => $this->library->contains($user, $request->target->absolute()),
			'existing' => $existing,
			'notPermitted' => $notPermitted,
		];
	}

	/**
	 * The bytes and names of the files the mode copies, of those the user's files still hold, and how many photos stay because their share allows no download (MOVE-006.37).
	 * @return array{bytes: int, names: list<string>, notPermitted: int}
	 */
	public function sources(Folder $userFolder, Folder $target, CopyRequest $request): array {
		$bytes = 0;
		$names = [];
		$notPermitted = 0;
		foreach ($request->photos as $photo) {
			$files = array_filter(array_map(fn (CopySource $source): ?File => $this->photos->listed($userFolder, $source->fileId), $photo->filesOf($request->mode)));
			if (array_filter($files, static fn (File $file): bool => !ShareRights::canCopyInto($file, $target)) !== []) {
				$notPermitted++;
				continue;
			}
			foreach ($files as $file) {
				$bytes += (int)$file->getSize();
				$names[] = $file->getName();
			}
		}
		return ['bytes' => $bytes, 'names' => $names, 'notPermitted' => $notPermitted];
	}

	/** The free bytes of the folder's storage, null when unknown or unlimited. */
	public static function freeBytes(Folder $folder): ?int {
		$free = $folder->getFreeSpace();
		return $free < 0 ? null : $free;
	}
}
