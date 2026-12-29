<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Keeps of the library the pictures `CopyMatcher` can find for a copy: those that share a document id, a content hash or an EXIF key with one (SELFOLDERS-002.45). */
final class OriginalCandidates {
	/** @var array<string, true> */
	private array $documents = [];
	/** @var array<string, true> */
	private array $hashes = [];
	/** @var array<string, true> */
	private array $keys = [];

	/** @param iterable<FileRow> $copies the copy rows with the values read */
	public function __construct(iterable $copies) {
		foreach ($copies as $row) {
			$this->documents += array_fill_keys($row->documentIds->all(), true);
			if ($row->contentHash !== null) {
				$this->hashes[$row->contentHash] = true;
			}
			if ($row->exif !== null) {
				$this->keys[$row->exif->index()] = true;
			}
		}
	}

	/**
	 * Every row of the pictures one of whose files shares a value with a copy.
	 * @param array<array-key, FileRow> $rows library rows of whole pictures
	 * @return list<FileRow>
	 */
	public function of(array $rows): array {
		$pictures = [];
		foreach ($rows as $row) {
			if ($this->shares($row)) {
				$pictures[$row->pictureId] = true;
			}
		}
		return array_values(array_filter($rows, static fn (FileRow $row): bool => isset($pictures[$row->pictureId])));
	}

	private function shares(FileRow $row): bool {
		if (($row->contentHash !== null && isset($this->hashes[$row->contentHash])) || ($row->exif !== null && isset($this->keys[$row->exif->index()]))) {
			return true;
		}
		foreach ([...$row->documentIds->document, ...$row->documentIds->original] as $id) {
			if (isset($this->documents[$id])) {
				return true;
			}
		}
		return false;
	}
}
