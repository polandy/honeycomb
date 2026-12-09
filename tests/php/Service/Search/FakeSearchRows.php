<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Search;

use OCA\Honeycomb\Domain\SearchFolder;
use OCA\Honeycomb\Domain\SearchRow;
use OCA\Honeycomb\Domain\Store\SearchRows;
use OCP\Constants;
use OCP\DB\Exception as DbException;
use OCP\Files\Folder;

/** A file cache in memory: folders by user path with the names of their listed files, which counts the rows each page reads. */
final class FakeSearchRows implements SearchRows {
	/** @var array<string, SearchFolder> by path */
	private array $folders = [];
	/** @var list<SearchRow> */
	private array $rows = [];
	private int $nextId = 1;
	/** The rows read since the last `reset()`. */
	public int $read = 0;
	/** The calls since the last `reset()`. */
	public int $calls = 0;
	/** The call, by method name, that fails with a database error. */
	public ?string $failing = null;

	/**
	 * Adds the folder at `$path` with files named `$names` and the user's `$permissions`, or one that cannot be read for `$unreadable`.
	 * @param list<string> $names
	 */
	public function add(string $path, array $names = [], ?string $unreadable = null, int $permissions = Constants::PERMISSION_ALL): self {
		$folder = new SearchFolder($this->nextId++, $path, $unreadable, $permissions);
		$this->folders[$path] = $folder;
		foreach ($names as $name) {
			$this->rows[] = new SearchRow($this->nextId++, $folder->id, $name, 1000, 1_700_000_000, 'etag', str_ends_with($name, '.JPG') ? 'image/jpeg' : 'image/x-canon-cr3');
		}
		return $this;
	}

	/** The file id of the file named `$name`. */
	public function idOf(string $name): int {
		foreach ($this->rows as $row) {
			if ($row->name === $name) {
				return $row->fileId;
			}
		}
		throw new \LogicException('No file named ' . $name);
	}

	public function remove(string $path): void {
		unset($this->folders[$path]);
	}

	public function reset(): void {
		$this->read = 0;
		$this->calls = 0;
	}

	/** @return list<SearchFolder> newest first, so the walk must sort them */
	#[\Override]
	public function folders(Folder $userFolder, Folder $start): array {
		$this->call(__FUNCTION__);
		$at = (string)$userFolder->getRelativePath($start->getPath());
		return array_reverse(array_values(array_filter($this->folders, static fn (SearchFolder $folder): bool => $at === '/' || $folder->path === $at || str_starts_with($folder->path, $at . '/'))));
	}

	/** @return array<int, int> */
	#[\Override]
	public function counts(array $folderIds): array {
		$this->call(__FUNCTION__);
		$counts = [];
		foreach ($this->rows as $row) {
			if (in_array($row->parent, $folderIds, true)) {
				$counts[$row->parent] = ($counts[$row->parent] ?? 0) + 1;
			}
		}
		return $counts;
	}

	/** @return list<SearchRow> */
	#[\Override]
	public function files(array $folderIds): array {
		$this->call(__FUNCTION__);
		return $this->counted(array_values(array_filter($this->rows, static fn (SearchRow $row): bool => in_array($row->parent, $folderIds, true))));
	}

	/** @return list<SearchRow> */
	#[\Override]
	public function filesAfter(int $folderId, string $after, int $limit): array {
		$this->call(__FUNCTION__);
		$rows = array_values(array_filter($this->rows, static fn (SearchRow $row): bool => $row->parent === $folderId && strcmp($row->name, $after) > 0));
		usort($rows, static fn (SearchRow $a, SearchRow $b): int => strcmp($a->name, $b->name));
		return $this->counted(array_slice($rows, 0, $limit));
	}

	private function call(string $method): void {
		$this->calls++;
		if ($this->failing === $method) {
			throw new DbException('the database went away');
		}
	}

	/**
	 * @param list<SearchRow> $rows
	 * @return list<SearchRow>
	 */
	private function counted(array $rows): array {
		$this->read += count($rows);
		return $rows;
	}
}
