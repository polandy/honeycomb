<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCP\Files\File;
use OCP\Files\Folder;

/** The photos and sidecars of the folders one chunk works in, each listed once and kept in step with the sidecars it creates. */
final class FolderFiles {
	/** @var array<int, array<int, string>> the paths by file id, by folder id */
	private array $paths = [];

	/** @return array<int, string> the path of each file of the folder below the user's files, by file id */
	public function of(Folder $home, Folder $folder): array {
		return $this->paths[$folder->getId()] ??= self::listed($home, $folder);
	}

	/** Takes in a sidecar the chunk created. */
	public function add(int $folderId, int $fileId, string $path): void {
		if (isset($this->paths[$folderId])) {
			$this->paths[$folderId][$fileId] = $path;
		}
	}

	/** Lists the folder anew the next time. */
	public function forget(int $folderId): void {
		unset($this->paths[$folderId]);
	}

	/** @return array<int, string> */
	private static function listed(Folder $home, Folder $folder): array {
		$paths = [];
		foreach ($folder->getDirectoryListing() as $node) {
			if ($node instanceof File && PhotoFiles::isListedType($node)) {
				$paths[$node->getId()] = (string)$home->getRelativePath($node->getPath());
			}
		}
		return $paths;
	}
}
