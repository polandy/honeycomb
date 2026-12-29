<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The search outward from each selection folder: level 1 is its parent's subtree, each level one folder higher, up to the user root (ADR 0113). */
final class SearchLevels {
	/** The user root, the folder the last level searches. */
	public const string ROOT = '/';

	/** The folder whose subtree the level searches for a selection folder; null above the user root. */
	public static function ancestor(string $folderPath, int $level): ?string {
		$names = self::names($folderPath);
		if ($level < 1 || $level > count($names)) {
			return null;
		}
		return self::ROOT . implode(self::ROOT, array_slice($names, 0, count($names) - $level));
	}

	/** The last level of a selection folder: the one that searches the user root. */
	public static function top(string $folderPath): int {
		return count(self::names($folderPath));
	}

	/**
	 * The folder each selection folder with a copy left searches at the level, by folder id.
	 * @param array<int, string> $folders path by folder id
	 * @param array<int, true> $pending the folders with a copy left
	 * @return array<int, string>
	 */
	public static function searched(array $folders, array $pending, int $level): array {
		$searched = [];
		foreach ($folders as $folderId => $path) {
			$ancestor = isset($pending[$folderId]) ? self::ancestor($path, $level) : null;
			if ($ancestor !== null) {
				$searched[$folderId] = $ancestor;
			}
		}
		return $searched;
	}

	/**
	 * The library folders level by level outward from the selection folders, by path within a level.
	 * @param array<int, string> $library path by folder id
	 * @param array<int, string> $folders the selection folders' paths
	 * @return array<int, string>
	 */
	public static function outward(array $library, array $folders): array {
		$levels = [];
		foreach ($folders as $folder) {
			for ($level = 1; ($ancestor = self::ancestor($folder, $level)) !== null; $level++) {
				$levels[$ancestor] = min($level, $levels[$ancestor] ?? $level);
			}
		}
		$ranked = [];
		foreach ($library as $folderId => $path) {
			$at = $path === '' ? self::ROOT : $path;
			$level = $levels[$at] ?? PHP_INT_MAX;
			while ($at !== self::ROOT) {
				$at = self::parent($at);
				$level = min($level, $levels[$at] ?? PHP_INT_MAX);
			}
			$ranked[$folderId] = [$level, $path];
		}
		asort($ranked);
		return array_map(static fn (array $rank): string => $rank[1], $ranked);
	}

	/**
	 * The library rows below any of the folders.
	 * @param list<FileRow> $rows
	 * @param list<string> $folders
	 * @return list<FileRow>
	 */
	public static function below(array $rows, array $folders): array {
		$found = [];
		foreach (self::grouped($rows, $folders) as $below) {
			foreach ($below as $row) {
				$found[$row->fileId] = $row;
			}
		}
		ksort($found);
		return array_values($found);
	}

	/**
	 * Whether the path lies below one of the folders.
	 * @param list<string> $folders
	 */
	public static function isBelow(string $path, array $folders): bool {
		$wanted = array_fill_keys($folders, true);
		while ($path !== self::ROOT && $path !== '') {
			$path = self::parent($path);
			if (isset($wanted[$path])) {
				return true;
			}
		}
		return false;
	}

	/**
	 * The deepest folder that holds all of the folders, with a slash at its end.
	 * @param non-empty-list<string> $folders
	 */
	public static function common(array $folders): string {
		$names = self::names($folders[0]);
		foreach ($folders as $folder) {
			$other = self::names($folder);
			$same = 0;
			while (isset($names[$same], $other[$same]) && $names[$same] === $other[$same]) {
				$same++;
			}
			$names = array_slice($names, 0, $same);
		}
		return $names === [] ? self::ROOT : self::ROOT . implode(self::ROOT, $names) . self::ROOT;
	}

	/**
	 * The library rows below each of the folders, in one walk up from every row.
	 * @param list<FileRow> $rows
	 * @param list<string> $folders
	 * @return array<string, list<FileRow>>
	 */
	public static function grouped(array $rows, array $folders): array {
		$grouped = array_fill_keys($folders, []);
		foreach ($rows as $row) {
			$folder = $row->path;
			while ($row->kind === FileRow::LIBRARY && $folder !== self::ROOT && $folder !== '') {
				$folder = self::parent($folder);
				if (isset($grouped[$folder])) {
					$grouped[$folder][] = $row;
				}
			}
		}
		return $grouped;
	}

	/**
	 * The selection folders that have a copy picture without a pair of the scan.
	 * @param array<int, list<FileRow>> $copies the copy rows by picture id
	 * @param array<int, mixed> $paired keyed by the copy ids with a pair of the scan
	 * @return array<int, true>
	 */
	public static function pending(array $copies, array $paired): array {
		$pending = [];
		foreach ($copies as $copyId => $rows) {
			if (!isset($paired[$copyId])) {
				$pending[$rows[0]->folderId ?? 0] = true;
			}
		}
		return $pending;
	}

	private static function parent(string $path): string {
		$cut = strrpos($path, self::ROOT);
		return $cut === false || $cut === 0 ? self::ROOT : substr($path, 0, $cut);
	}

	/** @return list<string> */
	private static function names(string $path): array {
		return array_values(array_filter(explode(self::ROOT, $path), static fn (string $name): bool => $name !== ''));
	}
}
