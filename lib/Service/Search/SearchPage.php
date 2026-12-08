<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Search;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\SearchFolder;
use OCA\Honeycomb\Domain\SearchMatches;
use OCA\Honeycomb\Domain\SearchQuery;
use OCA\Honeycomb\Domain\SearchRow;

/**
 * One search page as it is read: the matches, the photos looked at, the unreadable folders and the rows left to read (SEARCH-004).
 * @psalm-type SearchAnswer = array{matches: list<array{root: string, folder: string, name: string, files: list<array{fileId: int, name: string, kind: string, mime: string, size: int, mtime: int, etag: string}>}>, scanned: int, folder: ?string, nextCursor: ?string, unreadable: list<array{path: string, reason: string}>}
 */
final class SearchPage {
	/** @var list<array{root: string, folder: string, name: string, files: list<array{fileId: int, name: string, kind: string, mime: string, size: int, mtime: int, etag: string}>}> */
	private array $matches = [];
	/** @var list<array{path: string, reason: string}> */
	private array $unreadable = [];
	private int $scanned = 0;
	private int $read = 0;
	private ?string $folder = null;

	public function __construct(
		private int $rows,
		private SearchQuery $query,
		private PairingExtensions $extensions,
	) {
	}

	/** The file cache rows the page may still read. */
	public function left(): int {
		return max(0, $this->rows - $this->read);
	}

	/**
	 * Adds the photos of `$rows` in `$folder` below `$root`; `$read` rows were fetched for them.
	 * @param list<SearchRow> $rows
	 */
	public function read(string $root, SearchFolder $folder, array $rows, int $read): void {
		$this->read += $read;
		$this->folder = $folder->path;
		$found = SearchMatches::of($rows, $this->query, $this->extensions);
		$this->scanned += $found['scanned'];
		foreach ($found['matches'] as $match) {
			$this->matches[] = ['root' => $root, 'folder' => $folder->path, ...$match];
		}
	}

	/** Names `$folder`, which could not be read. */
	public function unreadable(SearchFolder $folder): void {
		$this->folder = $folder->path;
		$this->unreadable[] = ['path' => $folder->path, 'reason' => $folder->unreadable ?? SearchFolder::UNAVAILABLE];
	}

	/** @return SearchAnswer */
	public function answer(?string $nextCursor): array {
		return ['matches' => $this->matches, 'scanned' => $this->scanned, 'folder' => $this->folder, 'nextCursor' => $nextCursor, 'unreadable' => $this->unreadable];
	}
}
