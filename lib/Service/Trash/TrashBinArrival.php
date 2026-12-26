<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCP\Files\Cache\IFileAccess;

/** Tells after a delete whether a trash bin took the file, as Nextcloud reports deleting it for good as the same success (ADR 0030). */
final class TrashBinArrival {
	public function __construct(
		private IFileAccess $files,
	) {
	}

	/** Whether the deleted file still exists: a move to any trash bin keeps its file id, a delete for good removes its row. */
	public function kept(int $fileId): bool {
		return $this->files->getByFileId($fileId) !== null;
	}
}
