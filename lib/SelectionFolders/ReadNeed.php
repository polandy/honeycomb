<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** What a scan and the reading ahead still have to read of a file; a photo is hashed when it is a copy or has the size of one (SELFOLDERS-002). */
final readonly class ReadNeed {
	/** @var array<int, true> */
	private array $copySizes;

	/** @param list<FileRow> $copies every copy row of the scan */
	public function __construct(array $copies) {
		$this->copySizes = array_fill_keys(array_map(static fn (FileRow $row): int => $row->size, $copies), true);
	}

	/** Whether the file's content hash can match a copy's. */
	public function wantsHash(FileRow $row): bool {
		return $row->isPhoto() && ($row->kind === FileRow::COPY || isset($this->copySizes[$row->size]));
	}

	/** Whether the file is unread at its etag, or was read without the hash it needs by now. */
	public function isOpen(FileRow $row): bool {
		return !$row->isRead() || (!$row->unreadable && $row->contentHash === null && $this->wantsHash($row));
	}
}
