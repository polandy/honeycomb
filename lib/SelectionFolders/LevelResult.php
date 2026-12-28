<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** One copy at one search level: what the rules found, and whether that settles it (ADR 0105, 0113). */
final readonly class LevelResult {
	/**
	 * @param list<FileRow> $copy the copy's rows
	 * @param ?MatchResult $match null when a file of the copy could not be read
	 * @param list<FileRow> $original the rows of the one picture found, none for no or several pictures
	 * @param bool $last whether the copy's folder has no higher level
	 */
	public function __construct(
		public int $copyId,
		public int $folderId,
		private array $copy,
		public ?MatchResult $match,
		private array $original,
		private bool $last,
	) {
	}

	/** Whether the copy goes to no higher level: found, ambiguous, unreadable, or found nowhere up to the user root. */
	public function isSettled(): bool {
		return $this->match === null || $this->match->rule !== null || $this->last;
	}

	/**
	 * The rendered members of the copy and its original whose decoded pixels decide the class; null where the class needs no pixels (ADR 0106).
	 * @return ?array{FileRow, FileRow}
	 */
	public function comparable(): ?array {
		$copy = self::rendered($this->copy);
		$original = self::rendered($this->original);
		$hasRaw = array_filter($this->copy, static fn (FileRow $row): bool => $row->role === FileRow::RAW) !== [];
		if ($copy === null || $original === null || $hasRaw || ($copy->contentHash !== null && $copy->contentHash === $original->contentHash)) {
			return null;
		}
		return [$copy, $original];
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
