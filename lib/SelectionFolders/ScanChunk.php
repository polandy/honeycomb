<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;

/** One run of a scan: reads the library, then the copies, then matches, until the chunk or the time budget is spent (SELFOLDERS-002). */
final class ScanChunk {
	private int $taken = 0;
	private int $started;

	public function __construct(
		private readonly ScanStore $store,
		private readonly PhotoReader $reader,
		private readonly IUser $user,
		private readonly string $scanId,
		private readonly int $chunk,
		private readonly ITimeFactory $time,
		private readonly int $budgetSeconds,
	) {
		$this->started = $time->getTime();
	}

	/** Works from `$pass` on and moves the scan to the pass it reached. */
	public function work(string $pass): void {
		$userId = $this->user->getUID();
		$rows = $this->store->files($userId);
		$passes = [ScanService::LIBRARY, ScanService::COPIES, ScanService::MATCH];
		for ($at = (int)array_search($pass, $passes, true); $at < count($passes); $at++) {
			$finished = $passes[$at] === ScanService::MATCH ? $this->match($rows) : $this->read($rows, $passes[$at] === ScanService::LIBRARY ? FileRow::LIBRARY : FileRow::COPY);
			if (!$finished) {
				$this->store->setPass($userId, $this->scanId, $passes[$at], null);
				return;
			}
		}
		$this->store->setPass($userId, $this->scanId, FolderRow::DONE, $this->time->getTime());
	}

	private function spent(): bool {
		return $this->taken >= $this->chunk || $this->time->getTime() - $this->started >= $this->budgetSeconds;
	}

	/**
	 * Reads the unread rows of a kind; a library photo is hashed only when a copy has its size. Answers whether none is left.
	 * @param list<FileRow> $rows
	 */
	private function read(array &$rows, string $kind): bool {
		$copySizes = [];
		foreach ($rows as $row) {
			if ($row->kind === FileRow::COPY) {
				$copySizes[$row->size] = true;
			}
		}
		$read = [];
		foreach ($rows as $index => $row) {
			if ($row->kind !== $kind || $row->isRead()) {
				continue;
			}
			if ($this->spent()) {
				$this->store->saveFiles($this->user->getUID(), $read);
				return false;
			}
			$hash = $row->isPhoto() && ($kind === FileRow::COPY || isset($copySizes[$row->size]));
			$rows[$index] = $read[] = $this->reader->read($this->user, $row, $hash);
			$this->taken++;
		}
		$this->store->saveFiles($this->user->getUID(), $read);
		return true;
	}

	/**
	 * Matches the copy pictures without a pair of this scan, folder by folder. Answers whether none is left.
	 * @param list<FileRow> $rows
	 */
	private function match(array $rows): bool {
		$userId = $this->user->getUID();
		$matched = [];
		foreach ($this->store->pairs($userId) as $pair) {
			if ($pair->scanId === $this->scanId) {
				$matched[$pair->copyId] = true;
			}
		}
		$library = array_values(array_filter($rows, static fn (FileRow $row): bool => $row->kind === FileRow::LIBRARY));
		$copies = ScanService::pictures(array_values(array_filter($rows, static fn (FileRow $row): bool => $row->kind === FileRow::COPY)));
		$originals = ScanService::pictures($library);
		$matcher = new CopyMatcher($library);
		$order = array_map(static fn (FolderRow $folder): int => $folder->folderId, $this->store->folders($userId));
		uksort($copies, static fn (int $a, int $b): int => [array_search($copies[$a][0]->folderId, $order, true), $a] <=> [array_search($copies[$b][0]->folderId, $order, true), $b]);
		foreach ($copies as $copyId => $copy) {
			if (isset($matched[$copyId])) {
				continue;
			}
			if ($this->spent()) {
				return false;
			}
			$this->taken++;
			$this->store->savePair($userId, $this->pair($copyId, $copy, $matcher, $originals));
		}
		return true;
	}

	/**
	 * @param list<FileRow> $copy
	 * @param array<int, list<FileRow>> $originals
	 */
	private function pair(int $copyId, array $copy, CopyMatcher $matcher, array $originals): PairRow {
		$folderId = $copy[0]->folderId ?? 0;
		if (array_filter($copy, static fn (FileRow $row): bool => $row->unreadable) !== []) {
			return new PairRow($copyId, $folderId, $this->scanId, null, [], null);
		}
		$match = $matcher->match($copy);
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
