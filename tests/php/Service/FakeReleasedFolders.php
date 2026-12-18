<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\Store\ReleasedFolders;

/** The released selection folders in memory, by user. */
final class FakeReleasedFolders implements ReleasedFolders {
	/** @var array<string, list<int>> */
	public array $ids = [];

	#[\Override]
	public function released(string $userId): array {
		return $this->ids[$userId] ?? [];
	}
}
