<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** Where the groups a user marked *Not duplicates* are kept, by fingerprint (DUPLICATES-005, ADR 0097). */
interface DuplicateDismissalStore extends UserRowStore {
	/**
	 * The fingerprints the user dismissed.
	 * @return list<string>
	 * @throws \OCP\DB\Exception
	 */
	public function fingerprints(string $userId): array;

	/**
	 * Stores the dismissal; a fingerprint dismissed before keeps its row.
	 * @throws \OCP\DB\Exception
	 */
	public function dismiss(string $userId, string $fingerprint, int $at): void;
}
