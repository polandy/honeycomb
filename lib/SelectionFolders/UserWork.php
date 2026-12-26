<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Tells whether something the user waits for works on their files, which the reading ahead gives way to (ADR 0129). */
interface UserWork {
	/** Whether a scan or another server run of the user works now. */
	public function isWorking(string $userId): bool;
}
