<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Store\FlagStore;

/** Gives the copies inside the library the decision rows of their sources (MOVE-006.15). */
final class CopiedDecisions {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private FlagStore $flags,
	) {
	}

	/**
	 * Inserts each source's flag and *Keep RAW* under its copy's file id, stamped by `$userId`.
	 * @param array<int, int> $copies source file id → copy file id
	 * @throws \OCP\DB\Exception
	 */
	public function carry(string $userId, array $copies, int $now): void {
		$rows = [];
		foreach ($this->flags->find(array_keys($copies)) as $fileId => $flag) {
			$rows[] = new FileFlag($copies[$fileId], $flag->flag, $flag->keepRaw, $now, $userId);
		}
		if ($rows !== []) {
			$this->flags->takeOver($rows);
		}
	}
}
