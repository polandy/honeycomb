<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Matches the copies left at one search level, folder by folder, for the scan and the reading ahead alike (SELFOLDERS-002.22, ADR 0113). */
final readonly class LevelMatcher {
	/** @param array<int, string> $folders the selection folders' paths by id, in folder order */
	public function __construct(
		private array $folders,
		private StoredVisualHashes $visual,
	) {
	}

	/**
	 * The result of each copy without a pair whose folder searches this level, one at a time.
	 * @param array<int, list<FileRow>> $copies the copy rows by picture
	 * @param array<int, true> $paired the copies settled before
	 * @param list<FileRow> $library the library rows, at least those below the searched folders
	 * @return \Generator<int, LevelResult>
	 */
	public function results(array $copies, array $paired, array $library, int $level): \Generator {
		$searched = SearchLevels::searched($this->folders, SearchLevels::pending($copies, $paired), $level);
		$order = array_flip(array_keys($this->folders));
		uksort($copies, static fn (int $a, int $b): int => [$order[$copies[$a][0]->folderId ?? 0] ?? PHP_INT_MAX, $a] <=> [$order[$copies[$b][0]->folderId ?? 0] ?? PHP_INT_MAX, $b]);
		$below = SearchLevels::grouped($library, array_values(array_unique($searched)));
		$matchers = [];
		foreach ($copies as $copyId => $copy) {
			$folderId = $copy[0]->folderId ?? 0;
			if (isset($paired[$copyId]) || !isset($searched[$folderId])) {
				continue;
			}
			$ancestor = $searched[$folderId];
			$matchers[$ancestor] ??= [new CopyMatcher($below[$ancestor], $this->visual), ScanService::pictures($below[$ancestor])];
			[$matcher, $originals] = $matchers[$ancestor];
			$unreadable = array_filter($copy, static fn (FileRow $row): bool => $row->unreadable) !== [];
			$match = $unreadable ? null : $matcher->match($copy);
			$original = $match?->rule !== null && count($match->pictures) === 1 ? $originals[$match->pictures[0]] ?? [] : [];
			yield new LevelResult($copyId, $folderId, $copy, $match, $original, $level >= SearchLevels::top($this->folders[$folderId]));
		}
	}
}
