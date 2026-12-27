<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\Reason;

/** The `keep` of a trash request: per picture, in the order of `pictures`, the files its RAW leaves behind (DELETE-001.27). */
final class RawKeep {
	/**
	 * The kept file ids per picture index; none for a request without `keep`.
	 * @param array<array-key, mixed> $pictures
	 * @return array<int, list<int>>
	 * @throws InvalidRequestException
	 */
	public static function of(mixed $keep, array $pictures): array {
		if ($keep === null) {
			return [];
		}
		if (!is_array($keep) || !array_is_list($keep)) {
			throw InvalidRequestException::because(Reason::NotAList, 'keep must be a list');
		}
		if (count($keep) !== count($pictures)) {
			throw InvalidRequestException::because(Reason::BadValue, 'keep must have one entry per picture');
		}
		$parsed = [];
		$total = 0;
		/** @var mixed $fileIds */
		foreach ($keep as $fileIds) {
			if (!is_array($fileIds) || !array_is_list($fileIds) || array_filter($fileIds, static fn (mixed $id): bool => !is_int($id) || $id < 1) !== []) {
				throw InvalidRequestException::because(Reason::BadValue, 'Each keep entry must be a list of file ids');
			}
			$total += count($fileIds);
			/** @var list<int> $fileIds */
			$parsed[] = $fileIds;
		}
		if ($total > Limits::REQUEST_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::REQUEST_FILES . ' kept files');
		}
		return $parsed;
	}
}
