<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Whole library folders listed in one go, so a picture never lies in two blocks (SELFOLDERS-002.45). */
final readonly class LibraryBlock {
	/**
	 * @param array<int, string> $folders path by folder id, in reading order
	 * @param int $files how many photos and sidecars they hold
	 */
	public function __construct(
		public array $folders,
		public int $files,
	) {
	}

	/**
	 * The folders that hold a file in blocks of at most `$files` files, in their order; a larger folder is a block of its own.
	 * @param array<int, string> $folders path by folder id
	 * @param array<int, int> $counts files by folder id
	 * @return list<self>
	 */
	public static function pack(array $folders, array $counts, int $files): array {
		$blocks = [];
		$packed = [];
		$size = 0;
		foreach ($folders as $folderId => $path) {
			$count = $counts[$folderId] ?? 0;
			if ($count === 0) {
				continue;
			}
			if ($packed !== [] && $size + $count > $files) {
				$blocks[] = new self($packed, $size);
				[$packed, $size] = [[], 0];
			}
			$packed[$folderId] = $path;
			$size += $count;
		}
		return $packed === [] ? $blocks : [...$blocks, new self($packed, $size)];
	}
}
