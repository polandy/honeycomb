<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** The selection and slideshow folders whose copies are no longer locked on the duplicates page (DUPLICATES-006.14). */
interface ReleasedFolders {
	/**
	 * The ids of the user's released folders.
	 * @return list<int>
	 * @throws \OCP\DB\Exception
	 */
	public function released(string $userId): array;
}
