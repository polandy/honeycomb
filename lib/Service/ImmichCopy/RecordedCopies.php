<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\CopyRecord;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;

/** Checks recorded copies against the user's files: by file id, so wherever they lie now (IMMICH-008.32, IMMICH-009.8). */
final class RecordedCopies {
	/** The record's file while it has the recorded size and, once its etag moved, still the recorded SHA-1; else why not. */
	public static function file(Folder $userFolder, CopyRecord $record): File|RemovalReason {
		try {
			$file = $userFolder->getFirstNodeById($record->fileId);
		} catch (NotFoundException) {
			$file = null;
		}
		if (!$file instanceof File) {
			return RemovalReason::Missing;
		}
		return $file->getSize() !== $record->size || ($file->getEtag() !== $record->etag && base64_encode($file->hash('sha1', true)) !== $record->checksum)
			? RemovalReason::Changed
			: $file;
	}

	/**
	 * The files of a picture's members, null unless every member has a record of the original Immich holds now and its copy still holds.
	 * @param array<string, CopyRecord> $records by asset id
	 * @param non-empty-list<CopyMember> $members each with its asset id and the original's size and checksum
	 * @return non-empty-list<File>|null
	 */
	public static function files(Folder $userFolder, array $records, array $members): ?array {
		$files = [];
		foreach ($members as $member) {
			$record = $records[(string)$member->assetId] ?? null;
			$isCurrent = $record !== null && !$record->awaitsSidecar() && $record->size === $member->size && $record->checksum === $member->checksum;
			$file = $isCurrent ? self::file($userFolder, $record) : null;
			if (!$file instanceof File) {
				return null;
			}
			$files[] = $file;
		}
		return $files;
	}

	/** The file's path below the user's files. */
	public static function path(Folder $userFolder, File $file): string {
		return ltrim(substr($file->getPath(), strlen($userFolder->getPath())), '/');
	}
}
