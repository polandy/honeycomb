<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\Reason;

/**
 * The body of `POST …/selection-folders/trash`: pairs of a copy's files, lead first, and its original (SELFOLDERS-005 *Refusals*).
 * @psalm-type SentFile = array{fileId: int, etag: string}
 * @psalm-type SentPair = array{copy: non-empty-list<SentFile>, original: SentFile}
 */
final readonly class TrashRequest {
	/**
	 * The pairs; every copy file once, no original among the copy files, at most 500 copy files; an original may serve two pairs.
	 * @return non-empty-list<SentPair>
	 * @throws InvalidRequestException for anything else; nothing is touched
	 */
	public static function parse(mixed $pairs): array {
		if (!is_array($pairs) || $pairs === [] || !array_is_list($pairs)) {
			throw InvalidRequestException::because(Reason::NotAList, 'pairs is a non-empty list');
		}
		$parsed = [];
		$copyIds = [];
		/** @var mixed $pair */
		foreach ($pairs as $pair) {
			$copy = is_array($pair) ? $pair['copy'] ?? null : null;
			if (!is_array($copy) || $copy === [] || !array_is_list($copy)) {
				throw InvalidRequestException::because(Reason::NotAnObject, 'a pair has a non-empty list copy and an original');
			}
			$files = array_map(self::file(...), $copy);
			array_push($copyIds, ...array_column($files, 'fileId'));
			$parsed[] = ['copy' => $files, 'original' => self::file(is_array($pair) ? $pair['original'] ?? null : null)];
		}
		FileIds::eachOnce($copyIds);
		if (count($copyIds) > Limits::REQUEST_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::REQUEST_FILES . ' files');
		}
		if (array_intersect(array_column(array_column($parsed, 'original'), 'fileId'), $copyIds) !== []) {
			throw InvalidRequestException::because(Reason::Duplicate, 'an original is no copy file');
		}
		/** @var non-empty-list<SentPair> $parsed */
		return $parsed;
	}

	/**
	 * @return SentFile
	 * @throws InvalidRequestException
	 */
	private static function file(mixed $file): array {
		$fileId = is_array($file) ? $file['fileId'] ?? null : null;
		$etag = is_array($file) ? $file['etag'] ?? null : null;
		if (!is_int($fileId) || $fileId < 1 || !is_string($etag) || $etag === '') {
			throw InvalidRequestException::because(Reason::BadValue, 'each file has a positive fileId and an etag');
		}
		return ['fileId' => $fileId, 'etag' => $etag];
	}
}
