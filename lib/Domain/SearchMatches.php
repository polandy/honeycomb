<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Pairs the rows of one folder into photos and keeps those whose base name matches the query (SEARCH-001, SEARCH-004). */
final class SearchMatches {
	private const string SIDECAR = 'sidecar';

	/**
	 * The matching photos among `$rows`, by base name, and the number of photos looked at.
	 * @param list<SearchRow> $rows the rows of one folder
	 * @return array{matches: list<array{name: string, files: list<array{fileId: int, name: string, kind: string, mime: string, size: int, mtime: int, etag: string}>}>, scanned: int}
	 */
	public static function of(array $rows, SearchQuery $query, PairingExtensions $extensions): array {
		usort($rows, static fn (SearchRow $a, SearchRow $b): int => strcmp($a->name, $b->name));
		$pictures = PictureGroups::of(array_map(static fn (SearchRow $row): string => $row->name, $rows), $extensions, null);
		$matches = [];
		foreach ($pictures as $picture) {
			$base = pathinfo($rows[$picture['members'][0]]->name, PATHINFO_FILENAME);
			if ($query->matches($base)) {
				$files = [];
				foreach ($picture['members'] as $key) {
					$files[] = self::file($rows[$key], $extensions->roleOf(pathinfo($rows[$key]->name, PATHINFO_EXTENSION)) ?? self::SIDECAR);
				}
				foreach ($picture['sidecars'] as $key) {
					$files[] = self::file($rows[$key], self::SIDECAR);
				}
				$matches[] = ['name' => $base, 'files' => $files];
			}
		}
		return ['matches' => $matches, 'scanned' => count($pictures)];
	}

	/**
	 * How many of a full page of `$rows`, read by name, to keep so the next page starts with a whole photo: the trailing rows that share the last row's stem wait, unless every row does.
	 * @param list<SearchRow> $rows
	 */
	public static function kept(array $rows): int {
		$count = count($rows);
		if ($count === 0) {
			return 0;
		}
		$last = self::stem($rows[$count - 1]->name);
		for ($index = $count - 1; $index >= 0; $index--) {
			if (self::stem($rows[$index]->name) !== $last) {
				return $index + 1;
			}
		}
		return $count;
	}

	/** The case-folded name up to its first dot, which every file of one photo shares. */
	private static function stem(string $name): string {
		$dot = strpos($name, '.');
		return mb_strtolower($dot === false ? $name : substr($name, 0, $dot));
	}

	/** @return array{fileId: int, name: string, kind: string, mime: string, size: int, mtime: int, etag: string} */
	private static function file(SearchRow $row, string $kind): array {
		return ['fileId' => $row->fileId, 'name' => $row->name, 'kind' => $kind, 'mime' => $row->mime, 'size' => $row->size, 'mtime' => $row->mtime, 'etag' => $row->etag];
	}
}
