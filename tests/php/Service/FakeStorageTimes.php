<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\Store\StorageTimes;

/** A file cache that holds one storage mtime for every file. */
final readonly class FakeStorageTimes implements StorageTimes {
	public function __construct(
		private int $mtime,
	) {
	}

	#[\Override]
	public function of(array $fileIds): array {
		return array_fill_keys($fileIds, $this->mtime);
	}
}
