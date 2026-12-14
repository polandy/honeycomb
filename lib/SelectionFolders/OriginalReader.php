<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\IUser;

/** Reads files as they are right before a copy moves, never from a stored value (SELFOLDERS-005 *The server re-check*). */
interface OriginalReader {
	/** The photo or sidecar as it is now; null when it is gone or is no photo or sidecar. */
	public function current(IUser $user, int $fileId): ?FileNow;

	/** SHA-256 of the photo's bytes, read now; null when it cannot be read. */
	public function contentHash(IUser $user, int $fileId): ?string;

	/** The pixel hash of the photo, decoded now (ADR 0106); null when it cannot be decoded. */
	public function pixelHash(IUser $user, int $fileId): ?string;

	/**
	 * The tags the sidecars of the photo's picture hold now.
	 * @return list<string>
	 */
	public function tags(IUser $user, int $fileId): array;
}
