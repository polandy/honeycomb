<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderKindDetector;
use OCA\Honeycomb\Domain\Store\ReleasedFolders;

/** Which folders' copies belong to *Selection folders*: a selection or slideshow kind the module has not released (DUPLICATES-006). */
final readonly class FolderLocks {
	private const array LOCKED = [FolderKind::Selection, FolderKind::Slideshow];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ReleasedFolders $released = new NoReleasedFolders(),
	) {
	}

	/**
	 * The locked folders among `$folders`, by path.
	 * @param array<array-key, int> $folders the folder ids by path below the user's files
	 * @param array<int, FolderKind> $overrides the user's folder kinds by folder id
	 * @return array<string, true>
	 * @throws \OCP\DB\Exception
	 */
	public function locked(string $userId, array $folders, array $overrides): array {
		$kinds = array_filter($folders, static fn (int $folderId, int|string $path): bool => in_array($overrides[$folderId] ?? FolderKindDetector::detect((string)$path), self::LOCKED, true), ARRAY_FILTER_USE_BOTH);
		if ($kinds === []) {
			return [];
		}
		$released = array_flip($this->released->released($userId));
		$locked = [];
		foreach ($kinds as $path => $folderId) {
			if (!isset($released[$folderId])) {
				$locked[(string)$path] = true;
			}
		}
		return $locked;
	}
}
