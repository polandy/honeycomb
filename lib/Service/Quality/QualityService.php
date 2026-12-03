<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Quality;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\QualityValue;
use OCA\Honeycomb\Domain\Store\QualityStore;
use OCA\Honeycomb\Service\Files\CurrentRows;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Support\RetryOnConflict;
use OCP\IUser;

/** Stores the quality values the browser measured, each only for the current version of a photo the user may write to, noted as theirs (ADR 0046). */
final class QualityService {
	/** The most values one save may carry. */
	public const int SAVE_LIMIT = 1_000;

	public function __construct(
		private QualityStore $store,
		private UserPhotos $photos,
	) {
	}

	/**
	 * Stores the values of photos the user may write to at that etag, repeated on a unique-key conflict (SERIES-006.13); returns their file ids.
	 * @param array<array-key, mixed> $items
	 * @return list<int>
	 * @throws InvalidRequestException for a malformed item, a file id given twice or too many items
	 */
	public function save(IUser $user, array $items): array {
		$values = array_map(QualityValue::fromRequest(...), FileIds::items($items, self::SAVE_LIMIT));
		FileIds::eachOnce(array_map(static fn (QualityValue $value): int => $value->fileId, $values));
		$current = array_map(static fn (QualityValue $value): QualityValue => $value->by($user->getUID()), CurrentRows::of($this->photos, $user, $values));
		if ($current !== []) {
			RetryOnConflict::run(fn () => $this->store->replace($current));
		}
		return array_map(static fn (QualityValue $row): int => $row->fileId, $current);
	}
}
