<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\Store\DuplicateDismissalStore;

/** The dismissed duplicate groups in memory, by user and fingerprint. */
final class FakeDuplicateDismissalStore implements DuplicateDismissalStore {
	/** @var array<string, int> dismissal time, keyed `user/fingerprint` */
	public array $rows = [];

	#[\Override]
	public function fingerprints(string $userId): array {
		$prefix = $userId . '/';
		$found = [];
		foreach (array_keys($this->rows) as $key) {
			if (str_starts_with($key, $prefix)) {
				$found[] = substr($key, strlen($prefix));
			}
		}
		return $found;
	}

	#[\Override]
	public function dismiss(string $userId, string $fingerprint, int $at): void {
		$this->rows[$userId . '/' . $fingerprint] ??= $at;
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		foreach ($this->fingerprints($userId) as $fingerprint) {
			unset($this->rows[$userId . '/' . $fingerprint]);
		}
	}
}
