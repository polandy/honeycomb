<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Service\Files\UserPhotos;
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
	 * @return array{target: string, writable: bool, freeBytes: ?int, neededBytes: int, fits: bool, inLibrary: bool, existing: list<string>}
	 * @throws \OCA\Honeycomb\Domain\InvalidRequestException for a malformed request
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotFoundException for a missing target
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotReadableException for a target the user may not read
	 */
	public function plan(IUser $user, mixed $target, mixed $what, mixed $pictures): array {
		$request = CopyRequest::probe($target, $what, $pictures);
		$userFolder = $this->photos->userFolder($user);
		$folder = CopyTarget::resolve($userFolder, $request->target->absolute());
		['bytes' => $needed, 'names' => $names] = $this->sources($userFolder, $request);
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
		];
	}

	/**
	 * The bytes and names of the files the mode copies, of those the user's files still hold.
	 * @return array{bytes: int, names: list<string>}
	 */
	public function sources(Folder $userFolder, CopyRequest $request): array {
		$bytes = 0;
		$names = [];
		foreach ($request->photos as $photo) {
			foreach ($photo->filesOf($request->mode) as $source) {
				$file = $this->photos->listed($userFolder, $source->fileId);
				if ($file !== null) {
					$bytes += (int)$file->getSize();
					$names[] = $file->getName();
				}
			}
		}
		return ['bytes' => $bytes, 'names' => $names];
	}

	/** The free bytes of the folder's storage, null when unknown or unlimited. */
	public static function freeBytes(Folder $folder): ?int {
		$free = $folder->getFreeSpace();
		return $free < 0 ? null : $free;
	}
}
