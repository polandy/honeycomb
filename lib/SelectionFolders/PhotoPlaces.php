<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCP\IUser;

/** Where photos the scan named lie now, found by file id (SELFOLDERS-004.13). */
final readonly class PhotoPlaces {
	public const int MAX_FILES = 500;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private OriginalReader $files,
	) {
	}

	/**
	 * The path of each photo in the user's folder; a photo that is gone is left out.
	 * @return list<array{fileId: int, path: string}>
	 * @throws InvalidRequestException for no id, more than 500 or one that is no integer
	 */
	public function of(IUser $user, mixed $fileIds): array {
		if (!is_array($fileIds) || !array_is_list($fileIds) || $fileIds === [] || count($fileIds) > self::MAX_FILES) {
			throw InvalidRequestException::because(Reason::NotAList, 'fileIds is a list of 1 to ' . self::MAX_FILES . ' integers');
		}
		$places = [];
		/** @var mixed $fileId */
		foreach ($fileIds as $fileId) {
			if (!is_int($fileId)) {
				throw InvalidRequestException::because(Reason::BadFileId, 'a file id is an integer');
			}
			$now = $this->files->current($user, $fileId);
			if ($now !== null) {
				$places[] = ['fileId' => $fileId, 'path' => $now->path];
			}
		}
		return $places;
	}
}
