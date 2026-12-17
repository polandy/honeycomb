<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\VisualHashStore;

/** The stored visual hashes the tie-break reads: of the tie-break's method and the file's current etag only (ADR 0097, 0117). */
final readonly class StoredVisualHashes {
	public function __construct(
		private VisualHashStore $store,
	) {
	}

	/**
	 * The current hash of each row that has one, by file id.
	 * @param list<FileRow> $rows
	 * @return array<int, string>
	 */
	public function of(array $rows): array {
		$etags = [];
		foreach ($rows as $row) {
			$etags[$row->fileId] = $row->etag;
		}
		$hashes = [];
		foreach ($this->store->find(array_keys($etags)) as $fileId => $hash) {
			if ($hash->method === VisualTieBreak::METHOD && $hash->etag === ($etags[$fileId] ?? null)) {
				$hashes[$fileId] = $hash->hash;
			}
		}
		return $hashes;
	}
}
