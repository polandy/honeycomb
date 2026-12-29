<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Fills listed rows with what the scans and the earlier runs read of their etag, a chunk at a time (SELFOLDERS-002.45, ADR 0131). */
final readonly class KnownRows {
	private const int CHUNK = 500;

	public function __construct(
		private ScanStore $scans,
		private ReadAheadStore $ahead,
		private string $userId,
	) {
	}

	/**
	 * @param list<FileRow> $listed a later row of a file wins
	 * @return array<int, FileRow> by file id
	 */
	public function of(array $listed): array {
		$rows = [];
		foreach (array_chunk($listed, self::CHUNK) as $chunk) {
			$fileIds = array_map(static fn (FileRow $row): int => $row->fileId, $chunk);
			$scanned = [];
			foreach ($this->scans->rows($this->userId, $fileIds) as $row) {
				// The scan closes its own open try and names the photo; closed here too, it would be named twice.
				$scanned[$row->fileId] = $row->isPixelTryOpen() ? $row->withPixelHash(null) : $row;
			}
			$ahead = $this->ahead->find($this->userId, $fileIds);
			foreach ($chunk as $row) {
				$row = isset($scanned[$row->fileId]) ? $row->filledFrom($scanned[$row->fileId]) : $row;
				$rows[$row->fileId] = isset($ahead[$row->fileId]) ? $row->filledFrom($ahead[$row->fileId]) : $row;
			}
		}
		return $rows;
	}

	/**
	 * Drops the rows read ahead of files no longer listed.
	 * @param array<int, true> $listed by file id
	 */
	public function dropUnlisted(array $listed): void {
		$after = 0;
		while (($fileIds = $this->ahead->fileIds($this->userId, $after, self::CHUNK)) !== []) {
			$this->ahead->drop($this->userId, array_values(array_filter($fileIds, static fn (int $fileId): bool => !isset($listed[$fileId]))));
			$after = max($fileIds);
		}
	}
}
