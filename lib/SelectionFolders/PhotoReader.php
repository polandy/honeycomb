<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\IUser;

/** Reads what the match needs from one file, never writing it (SELFOLDERS-002.19). */
interface PhotoReader {
	/** The row with its document ids, EXIF key and, when asked, content hash; marked unreadable when the file or its hash cannot be read, with the values read before the failure. A row already read gets only the hash. */
	public function read(IUser $user, FileRow $row, bool $hash): FileRow;

	/** The row with the pixel hash of its etag; null as the hash when too large or not decodable (ADR 0106), or when an earlier try is still open, which is logged and not repeated. */
	public function withPixelHash(IUser $user, FileRow $row): FileRow;
}
