<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCP\Files\Folder;
use OCP\Share\IShareProvider;

/** Whether the user shares a folder with someone: the folder, a folder above it or a file in it (DELETE-005.5; ADR 0135). */
final class FolderShares {
	/** @var array<string, bool> whether a folder or one above it is shared, by path */
	private array $within = [];
	/** @var array<int, array<int, mixed>> the children the other providers share of each folder asked, by its file id */
	private array $children = [];

	/**
	 * @param array<int, true> $shared the files and folders the user shares, by file id
	 * @param array<int, true> $parents the folders those lie in, by file id
	 * @param array<string, true> $mountedIn the folders that hold a mount the user shares on, by path
	 * @param list<IShareProvider> $others providers that can only be asked folder by folder
	 */
	public function __construct(
		private string $userId,
		private Folder $userFolder,
		private array $shared,
		private array $parents,
		private array $mountedIn,
		private array $others,
	) {
	}

	/** Whether the folder, a folder above it up to the user's files, or a file in it is shared by the user. */
	public function isShared(Folder $folder): bool {
		return isset($this->parents[$folder->getId()])
			|| isset($this->mountedIn[$folder->getPath()])
			|| $this->childrenOf($folder) !== []
			|| $this->isWithinShare($folder);
	}

	private function isWithinShare(Folder $folder): bool {
		if (strlen($folder->getPath()) <= strlen($this->userFolder->getPath())) {
			return false;
		}
		return $this->within[$folder->getPath()] ??= isset($this->shared[$folder->getId()])
			|| isset($this->childrenOf($folder->getParent())[$folder->getId()])
			|| $this->isWithinShare($folder->getParent());
	}

	/** @return array<int, mixed> */
	private function childrenOf(Folder $folder): array {
		if ($this->others === []) {
			return [];
		}
		return $this->children[$folder->getId()] ??= array_replace([], ...array_map(fn (IShareProvider $provider): array => $provider->getSharesInFolder($this->userId, $folder, false), $this->others));
	}
}
