<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Flag;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\IUser;

/** Reads the stored flags of given photos the user reaches (DECISIONS-001.45). */
final class FlagLookup {
	public function __construct(
		private FlagStore $store,
		private UserPhotos $photos,
	) {
	}

	/**
	 * The flags of the photos in `$fileIds` the user reaches that have a row, in the given order.
	 * @param array<array-key, mixed> $fileIds
	 * @return list<array{fileId: int, flag: string, keepRaw: bool, updatedAt: int}>
	 * @throws InvalidRequestException for a malformed list or a file id given twice
	 * @throws \OCP\DB\Exception
	 */
	public function lookup(IUser $user, array $fileIds): array {
		$reached = $this->photos->photos($user, FileIds::eachOnce(FileIds::parse($fileIds, Limits::ENTRIES)));
		$rows = $reached === [] ? [] : $this->store->find($reached);
		$flags = [];
		foreach ($reached as $fileId) {
			$flag = $rows[$fileId] ?? null;
			if ($flag !== null) {
				$flags[] = ['fileId' => $fileId, 'flag' => $flag->flag->value, 'keepRaw' => $flag->keepRaw, 'updatedAt' => $flag->updatedAt];
			}
		}
		return $flags;
	}
}
