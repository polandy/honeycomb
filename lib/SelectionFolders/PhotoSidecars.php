<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\Xmp\TagChange;
use OCP\IUser;

/** Reads and writes the tags in the sidecars of a photo's picture; the photo files themselves are never written. */
interface PhotoSidecars {
	/**
	 * The photo where it lies now with every sidecar of its picture read.
	 * @throws PhotoNotTaggedException
	 */
	public function open(IUser $user, int $fileId, FolderFiles $files): OpenPhoto;

	/**
	 * Writes the change into the sidecars at the etags read; one changed meanwhile is read again and merged once more.
	 * @throws PhotoNotTaggedException
	 */
	public function save(IUser $user, OpenPhoto $photo, TagChange $change, FolderFiles $files): void;
}
