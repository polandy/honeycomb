<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\Store\ReleasedFolders;

/** No folder is released: the lock holds while no module answers (ADR 0104, DUPLICATES-006). */
final class NoReleasedFolders implements ReleasedFolders {
	#[\Override]
	public function released(string $userId): array {
		return [];
	}
}
