<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\ShareRights;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\IUser;

/** Rechecks the requested file ids against the user's folder, the read permission and the share's download permission (DOWNLOAD-001.4, .19). */
final class DownloadPlanner {
	public function __construct(
		private UserPhotos $photos,
	) {
	}

	/**
	 * The readable photo files of `$pictures`, a list of pictures each a list of file ids.
	 * @throws InvalidRequestException for a malformed request
	 * @throws NothingToDownloadException when no file is readable
	 */
	public function plan(IUser $user, mixed $pictures): DownloadPlan {
		$requested = self::parse($pictures);
		$found = $this->photos->photoFiles($user, array_merge(...$requested));
		$kept = [];
		$skipped = 0;
		foreach ($requested as $fileIds) {
			$files = [];
			foreach ($fileIds as $fileId) {
				$file = $found[$fileId] ?? null;
				if ($file !== null && $file->isReadable() && ShareRights::canDownload($file)) {
					$files[] = $file;
				} else {
					$skipped++;
				}
			}
			if ($files !== []) {
				$kept[] = $files;
			}
		}
		if ($kept === []) {
			throw new NothingToDownloadException('None of the requested files can be read');
		}
		return new DownloadPlan($kept, $skipped);
	}

	/**
	 * @return list<non-empty-list<int>>
	 * @throws InvalidRequestException
	 */
	private static function parse(mixed $pictures): array {
		if (!is_array($pictures)) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must be a list');
		}
		$parsed = [];
		foreach (FileIds::items($pictures, Limits::ENTRIES) as $picture) {
			if (!is_array($picture) || $picture === []) {
				throw InvalidRequestException::because(Reason::NotAList, 'Each picture must be a non-empty list of file ids');
			}
			$parsed[] = FileIds::parse($picture, Limits::ENTRIES);
		}
		$fileIds = array_merge(...$parsed);
		if (count($fileIds) > Limits::ENTRIES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::ENTRIES . ' files');
		}
		FileIds::eachOnce($fileIds);
		/** @var list<non-empty-list<int>> $parsed */
		return $parsed;
	}
}
