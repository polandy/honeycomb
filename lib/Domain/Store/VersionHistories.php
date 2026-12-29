<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\KeptReason;
use OCP\Files\File;

/** Tells from digiKam's edit history whether a file is a version of another photo (DUPLICATES-002.21). */
interface VersionHistories {
	/** `Version`, `Unreadable` when the history cannot be read, else null; an answer is remembered for the file's etag. */
	public function listed(File $file): ?KeptReason;

	/** The same, read from the file now: the check right before a removal. */
	public function fresh(File $file): ?KeptReason;
}
