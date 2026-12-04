<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCP\Files\File;

/** Rescans a file from its storage and reads the ETag the file cache then holds, so a delete for good sees an edit the cache missed (DELETE-001.21). */
final class FreshEtag {
	/** The ETag after the rescan, empty when the file cache has no entry for the file. */
	public function of(File $file): string {
		$storage = $file->getStorage();
		$path = $file->getInternalPath();
		$storage->getScanner()->scanFile($path);
		$entry = $storage->getCache()->get($path);
		return $entry === false ? '' : (string)$entry['etag'];
	}
}
