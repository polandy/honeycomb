<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A file of the user as it is right now: its etag and its path in the user's files (SELFOLDERS-005). */
final readonly class FileNow {
	public function __construct(
		public string $etag,
		public string $path,
	) {
	}
}
