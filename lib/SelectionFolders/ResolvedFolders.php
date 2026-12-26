<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\ReleasedFolders;

/** The *Resolved* folders release the duplicates lock: those any tag run logged a trashed copy for (SELFOLDERS-001.14, SELFOLDERS-006). */
final readonly class ResolvedFolders implements ReleasedFolders {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
	) {
	}

	#[\Override]
	public function released(string $userId): array {
		return $this->store->trashedFolders($userId);
	}
}
