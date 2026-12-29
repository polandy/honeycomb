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
	/** @var list<FileRow> every copy row, updated with what is read */
	private array $copies = [];
	/** @var array<int, FileRow> the rows whose pixels this chunk looked at; the loaded ones stay as they were */
	private array $hashed = [];
	/** @var array<int, string> the scan's folders by id, in folder order */
	private array $folders = [];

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
		$this->copies = $this->store->copies($userId);
		foreach ($this->store->folders($userId) as $folder) {
			$this->folders[$folder->folderId] = $folder->path;
		}
		$at = ScanPass::parse($stored);
		while ($at->pass !== FolderRow::DONE) {
			$finished = match ($at->pass) {
				ScanService::COPIES => $this->readCopies(),
				ScanService::LIBRARY => $this->readLibrary($at->level),
				default => $this->match($at->level),
			};
			if (!$finished) {
				if (!$this->finishedMeanwhile()) {
					$this->store->setPass($userId, $this->scanId, $at->stored(), null, $this->time->getTime());
				}
				return;
			}
			$at = $this->next($at);
		}
		$now = $this->time->getTime();
		$this->store->setPass($userId, $this->scanId, FolderRow::DONE, $now, $now);
	}

	/** Whether a worker that took the run over ended the scan while this one worked (SELFOLDERS-002.44). */
	private function finishedMeanwhile(): bool {
		$folder = $this->store->folders($this->user->getUID())[0] ?? null;
		return $folder !== null && $folder->scanId === $this->scanId && $folder->pass === FolderRow::DONE;
	}

	/** The pass after a finished one: the copies lead to level 1, a level's reading to its match, its match to the next level while a folder has a copy left. */
	private function next(ScanPass $at): ScanPass {
		return match ($at->pass) {
			ScanService::COPIES => new ScanPass(ScanService::LIBRARY, 1),
			ScanService::LIBRARY => new ScanPass(ScanService::MATCH, $at->level),
			default => $this->searched($at->level + 1) === [] ? new ScanPass(FolderRow::DONE, 0) : new ScanPass(ScanService::LIBRARY, $at->level + 1),
		};
	}

	/** @return list<string> the folders the selection folders with a copy left search at the level */
	private function searched(int $level): array {
		$pending = SearchLevels::pending(ScanService::pictures($this->copies), $this->paired());
		return array_values(array_unique(SearchLevels::searched($this->folders, $pending, $level)));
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

	private function spent(): bool {
		return $this->taken >= $this->chunk || $this->time->getTime() - $this->started >= $this->budgetSeconds;
	}

	/** Reads the copies not read yet; answers whether none is left. */
	private function readCopies(): bool {
		$need = new ReadNeed($this->copies);
		[$read, $finished] = $this->read(array_values(array_filter($this->copies, $need->isOpen(...))), $need);
		$this->copies = array_map(static fn (FileRow $row): FileRow => $read[$row->fileId] ?? $row, $this->copies);
		return $finished;
	}

	/** Reads the library files not read yet below the folders the level searches; answers whether none is left. */
	private function readLibrary(int $level): bool {
		$userId = $this->user->getUID();
		$need = new ReadNeed($this->copies);
		foreach (array_chunk($this->store->openLibraryIds($userId, $this->searched($level)), $this->chunk) as $fileIds) {
			if ($this->spent() || !$this->read($this->store->rows($userId, $fileIds), $need)[1]) {
				return false;
			}
		}
		return true;
	}

	/**
	 * Takes what was read ahead and reads the rest until the chunk is spent, then stores both.
	 * @param list<FileRow> $rows
	 * @return array{array<int, FileRow>, bool} the rows read by file id, and whether none is left
	 */
	private function read(array $rows, ReadNeed $need): array {
		$read = [];
		$finished = true;
		foreach ($this->store->filled($this->user->getUID(), $rows) as $row) {
			if ($need->isOpen($row)) {
				if ($this->spent()) {
					$finished = false;
					continue;
				}
				$row = $this->reader->read($this->user, $row, $need->wantsHash($row));
				$this->taken++;
			}
			$read[$row->fileId] = $row;
		}
		$this->store->saveFiles($this->user->getUID(), array_values($read));
		return [$read, $finished];
	}

	/**
	 * Matches the copies left of each folder this level searches against the library below its searched folder.
	 * A copy found, or ambiguous, gets its pair; one found nowhere gets *No original* at its folder's last level. Answers whether none is left.
	 */
	private function match(int $level): bool {
		$userId = $this->user->getUID();
		$library = $this->store->libraryBelow($userId, $this->searched($level));
		$results = (new LevelMatcher($this->folders, $this->visual))->results(ScanService::pictures($this->copies), $this->paired(), $library, $level);
		foreach ($results as $result) {
			if ($this->spent()) {
				return false;
			}
			if (!$result->isSettled()) {
				continue;
			}
			$this->taken++;
			$this->store->savePair($userId, new PairRow($result->copyId, $result->folderId, $this->scanId, $result->match?->rule, $result->match->pictures ?? [], $this->pixels($result)));
		}
		return true;
	}

	/** Compares the decoded pixels of the rendered members where their bytes differ; null where the class needs no pixels (ADR 0106). */
	private function pixels(LevelResult $result): ?string {
		$rows = $result->comparable();
		if ($rows === null) {
			return null;
		}
		[$copyHash, $originalHash] = array_map(fn (FileRow $row): ?string => $this->pixelHash($row)->pixelHash, $rows);
		if ($copyHash === null || $originalHash === null) {
			return PairRow::NOT_COMPARABLE;
		}
		return $copyHash === $originalHash ? PairRow::PIXELS_EQUAL : PairRow::PIXELS_DIFFER;
	}

	private function pixelHash(FileRow $row): FileRow {
		$row = $this->hashed[$row->fileId] ?? $row;
		if ($row->hasPixelHash() && !$row->isPixelTryOpen()) {
			return $row;
		}
		$userId = $this->user->getUID();
		$hashed = $this->store->filled($userId, [$row])[0];
		if (!$hashed->hasPixelHash() || $hashed->isPixelTryOpen()) {
			$this->store->saveFiles($userId, [$row->withPixelTry()]);
			$hashed = $this->reader->withPixelHash($this->user, $row);
			$this->taken++;
		}
		$this->store->saveFiles($userId, [$hashed]);
		return $this->hashed[$row->fileId] = $hashed;
	}
}
