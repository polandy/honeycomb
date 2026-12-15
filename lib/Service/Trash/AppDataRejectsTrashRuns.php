<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\Store\RejectsTrashRuns;

/** Keeps each user's delete-rejected run as one JSON file in the app's data (ADR 0108). */
final class AppDataRejectsTrashRuns extends AppDataUserJobs implements RejectsTrashRuns {
	#[\Override]
	protected function folderName(): string {
		return 'rejects-trash-runs';
	}
}
