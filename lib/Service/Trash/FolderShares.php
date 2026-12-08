<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCP\Files\Folder;
use OCP\Share\IManager as IShareManager;

/** Whether the user shares a folder with someone: the folder, a folder above it or a file in it (DELETE-005.5; ADR 0090). */
final class FolderShares {
	/** @var array<int, array<int, mixed>> the shared children of each folder asked, by its file id */
	private array $sharedChildren = [];

	public function __construct(
		private IShareManager $shares,
		private string $userId,
		private Folder $userFolder,
	) {
	}

	/** Whether the folder, a folder above it up to the user's files, or a file in it is shared by the user. */
	public function isShared(Folder $folder): bool {
		if ($this->childrenOf($folder) !== []) {
			return true;
		}
		$top = $this->userFolder->getPath();
		$node = $folder;
		while ($node->getPath() !== $top && strlen($node->getPath()) > strlen($top)) {
			$parent = $node->getParent();
			if (isset($this->childrenOf($parent)[$node->getId()])) {
				return true;
			}
			$node = $parent;
		}
		return false;
	}

	/** @return array<int, mixed> */
	private function childrenOf(Folder $folder): array {
		return $this->sharedChildren[$folder->getId()] ??= $this->shares->getSharesInFolder($this->userId, $folder);
	}
}
