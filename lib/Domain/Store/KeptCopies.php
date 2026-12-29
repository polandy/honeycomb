<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\KeptReason;
use OCP\IUser;

/** Tells which copies of the duplicate groups may not go to the trash bin (DUPLICATES-006.27). */
interface KeptCopies {
	/**
	 * Why each copy that stays does, by its lead's file id; a copy that may go is left out.
	 * @param list<DuplicateCopy> $copies
	 * @return array<int, KeptReason>
	 */
	public function of(IUser $user, array $copies): array;
}
