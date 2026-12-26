<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;

/** One run of a scan: reads the copies, then searches outward level by level, reading and matching, until the chunk or the time budget is spent (SELFOLDERS-002, ADR 0113). */
final class ScanChunk {
	private int $taken = 0;
	private int $started;

	public function __construct(
		private readonly ScanStore $store,
		private readonly PhotoReader $reader,
		private readonly StoredVisualHashes $visual,
		private readonly IUser $user,
		private readonly string $scanId,
		private readonly int $chunk,
		private readonly ITimeFactory $time,
		private readonly int $budgetSeconds,
	) {
		$this->started = $time->getTime();
	}

	/** Works from the stored pass on and moves the scan to the pass and level it reached. */
	public function work(string $stored): void {
		$userId = $this->user->getUID();
		$rows = $this->store->files($userId);
		$at = ScanPass::parse($stored);
		while ($at->pass !== FolderRow::DONE) {
			$finished = match ($at->pass) {
				ScanService::COPIES => $this->read($rows, array_values(array_filter($rows, static fn (FileRow $row): bool => $row->kind === FileRow::COPY))),
				ScanService::LIBRARY => $this->read($rows, SearchLevels::below($rows, array_values($this->searched($rows, $at->level)))),
				default => $this->match($rows, $at->level),
			};
			if (!$finished) {
				if (!$this->finishedMeanwhile()) {
					$this->store->setPass($userId, $this->scanId, $at->stored(), null);
				}
				return;
			}
			$at = $this->next($rows, $at);
		}
		$this->store->setPass($userId, $this->scanId, FolderRow::DONE, $this->time->getTime());
	}

	/** Whether a worker that took the run over ended the scan while this one worked (SELFOLDERS-002.30). */
	private function finishedMeanwhile(): bool {
		$folder = $this->store->folders($this->user->getUID())[0] ?? null;
		return $folder !== null && $folder->scanId === $this->scanId && $folder->pass === FolderRow::DONE;
	}

	/**
	 * The pass after a finished one: the copies lead to level 1, a level's reading to its match, its match to the next level while a folder has a copy left.
	 * @param list<FileRow> $rows
	 */
	private function next(array $rows, ScanPass $at): ScanPass {
		return match ($at->pass) {
			ScanService::COPIES => new ScanPass(ScanService::LIBRARY, 1),
			ScanService::LIBRARY => new ScanPass(ScanService::MATCH, $at->level),
			default => $this->searched($rows, $at->level + 1) === [] ? new ScanPass(FolderRow::DONE, 0) : new ScanPass(ScanService::LIBRARY, $at->level + 1),
		};
	}

	/**
	 * The folder each selection folder with a copy left searches at the level.
	 * @param list<FileRow> $rows
	 * @return array<int, string>
	 */
	private function searched(array $rows, int $level): array {
		return SearchLevels::searched($this->folderPaths(), SearchLevels::pending(self::copies($rows), $this->paired()), $level);
	}

	/** @return array<int, string> the scan's folders by id, in folder order */
	private function folderPaths(): array {
		$paths = [];
		foreach ($this->store->folders($this->user->getUID()) as $folder) {
			$paths[$folder->folderId] = $folder->path;
		}
		return $paths;
	}

	/** @return array<int, true> the copies with a pair of this scan */
	private function paired(): array {
		$paired = [];
		foreach ($this->store->pairs($this->user->getUID()) as $pair) {
			if ($pair->scanId === $this->scanId) {
				$paired[$pair->copyId] = true;
			}
		}
		return $paired;
	}

	/**
	 * @param list<FileRow> $rows
	 * @return array<int, list<FileRow>> the copy rows by picture
	 */
	private static function copies(array $rows): array {
		return ScanService::pictures(array_values(array_filter($rows, static fn (FileRow $row): bool => $row->kind === FileRow::COPY)));
	}

	private function spent(): bool {
		return $this->taken >= $this->chunk || $this->time->getTime() - $this->started >= $this->budgetSeconds;
	}

	/**
	 * Reads the unread rows of those given; a library photo is hashed only when a copy has its size. Answers whether none is left.
	 * @param list<FileRow> $rows every row, updated with what is read
	 * @param list<FileRow> $wanted
	 */
	private function read(array &$rows, array $wanted): bool {
		$copySizes = [];
		foreach ($rows as $row) {
			if ($row->kind === FileRow::COPY) {
				$copySizes[$row->size] = true;
			}
		}
		$read = [];
		$finished = true;
		foreach ($wanted as $row) {
			if ($row->isRead()) {
				continue;
			}
			if ($this->spent()) {
				$finished = false;
				break;
			}
			$hash = $row->isPhoto() && ($row->kind === FileRow::COPY || isset($copySizes[$row->size]));
			$read[$row->fileId] = $this->reader->read($this->user, $row, $hash);
			$this->taken++;
		}
		$this->store->saveFiles($this->user->getUID(), array_values($read));
		$rows = array_map(static fn (FileRow $row): FileRow => $read[$row->fileId] ?? $row, $rows);
		return $finished;
	}

	/**
	 * Matches the copies left of each folder this level searches against the library below its searched folder, folder by folder.
	 * A copy found, or ambiguous, gets its pair; one found nowhere gets *No original* at its folder's last level. Answers whether none is left.
	 * @param list<FileRow> $rows
	 */
	private function match(array $rows, int $level): bool {
		$userId = $this->user->getUID();
		$paired = $this->paired();
		$copies = self::copies($rows);
		$folders = $this->folderPaths();
		$searched = SearchLevels::searched($folders, SearchLevels::pending($copies, $paired), $level);
		$order = array_flip(array_keys($folders));
		uksort($copies, static fn (int $a, int $b): int => [$order[$copies[$a][0]->folderId ?? 0] ?? PHP_INT_MAX, $a] <=> [$order[$copies[$b][0]->folderId ?? 0] ?? PHP_INT_MAX, $b]);
		$below = SearchLevels::grouped($rows, array_values(array_unique($searched)));
		$matchers = [];
		foreach ($copies as $copyId => $copy) {
			$folderId = $copy[0]->folderId ?? 0;
			if (isset($paired[$copyId]) || !isset($searched[$folderId])) {
				continue;
			}
			if ($this->spent()) {
				return false;
			}
			$ancestor = $searched[$folderId];
			$matchers[$ancestor] ??= [new CopyMatcher($below[$ancestor], $this->visual), ScanService::pictures($below[$ancestor])];
			[$matcher, $originals] = $matchers[$ancestor];
			$pair = $this->pair($copyId, $copy, $matcher, $originals, $level >= SearchLevels::top($folders[$folderId]));
			if ($pair === null) {
				continue;
			}
			$this->taken++;
			$this->store->savePair($userId, $pair);
		}
		return true;
	}

	/**
	 * The copy's pair at this level; null while it is found nowhere yet and a higher level is left.
	 * @param list<FileRow> $copy
	 * @param array<int, list<FileRow>> $originals
	 */
	private function pair(int $copyId, array $copy, CopyMatcher $matcher, array $originals, bool $last): ?PairRow {
		$folderId = $copy[0]->folderId ?? 0;
		if (array_filter($copy, static fn (FileRow $row): bool => $row->unreadable) !== []) {
			return new PairRow($copyId, $folderId, $this->scanId, null, [], null);
		}
		$match = $matcher->match($copy);
		if ($match->rule === null && !$last) {
			return null;
		}
		$pixels = $match->rule !== null && count($match->pictures) === 1 ? $this->pixels($copy, $originals[$match->pictures[0]] ?? []) : null;
		return new PairRow($copyId, $folderId, $this->scanId, $match->rule, $match->pictures, $pixels);
	}

	/**
	 * Compares the decoded pixels of the rendered members where their bytes differ; null where the class needs no pixels (ADR 0106).
	 * @param list<FileRow> $copy
	 * @param list<FileRow> $original
	 */
	private function pixels(array $copy, array $original): ?string {
		$copyRendered = self::rendered($copy);
		$originalRendered = self::rendered($original);
		$hasRaw = array_filter($copy, static fn (FileRow $row): bool => $row->role === FileRow::RAW) !== [];
		if ($copyRendered === null || $originalRendered === null || $hasRaw || ($copyRendered->contentHash !== null && $copyRendered->contentHash === $originalRendered->contentHash)) {
			return null;
		}
		$copyHash = $this->pixelHash($copyRendered)->pixelHash;
		$originalHash = $this->pixelHash($originalRendered)->pixelHash;
		if ($copyHash === null || $originalHash === null) {
			return PairRow::NOT_COMPARABLE;
		}
		return $copyHash === $originalHash ? PairRow::PIXELS_EQUAL : PairRow::PIXELS_DIFFER;
	}

	private function pixelHash(FileRow $row): FileRow {
		if ($row->hasPixelHash()) {
			return $row;
		}
		$hashed = $this->reader->withPixelHash($this->user, $row);
		$this->store->saveFiles($this->user->getUID(), [$hashed]);
		$this->taken++;
		return $hashed;
	}

	/** @param list<FileRow> $rows */
	private static function rendered(array $rows): ?FileRow {
		foreach ($rows as $row) {
			if ($row->role === FileRow::RENDERED) {
				return $row;
			}
		}
		return null;
	}
}
