<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCA\Honeycomb\Domain\Store\ExistingFiles;
use OCP\Files\Cache\IScanner;
use OCP\Files\Folder;
use Psr\Log\LoggerInterface;

/** Tells whether a folder is really empty before it is removed as empty (DUPLICATES-006.26, SELFOLDERS-006.7, MOVE-002.23). */
final readonly class FolderContents {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ExistingFiles $files,
		private LoggerInterface $logger,
	) {
	}

	/** Whether nothing is in the folder, hidden files, what the user may not see and what only the storage knows included; null when that cannot be read. */
	public function isEmpty(Folder $folder): ?bool {
		$folderId = $folder->getId();
		try {
			if ($folder->getDirectoryListing() !== [] || $this->files->holdsAny($folderId)) {
				return false;
			}
			// Last: a scan that sees only the user's part of the storage would drop the rows of what is hidden.
			$folder->getStorage()->getScanner()->scan($folder->getInternalPath(), IScanner::SCAN_SHALLOW);
			return !$this->files->holdsAny($folderId);
		} catch (\Throwable $failure) {
			$this->logger->warning('A folder could not be read, so it is not removed as empty.', ['folderId' => $folderId, 'exception' => $failure]);
			return null;
		}
	}
}
