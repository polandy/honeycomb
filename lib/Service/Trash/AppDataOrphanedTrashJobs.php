<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\Store\OrphanedTrashJobs;

/** Keeps each user's orphaned-sidecar trash job as one JSON file in the app's data (ADR 0099). */
final class AppDataOrphanedTrashJobs extends AppDataUserJobs implements OrphanedTrashJobs {
	#[\Override]
	protected function folderName(): string {
		return 'orphaned-trash-jobs';
	}
}
