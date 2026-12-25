<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

/** The copy as it was stored. */
final readonly class ExportedFile {
	/** @param string $path its path below the user's files, with a leading slash */
	public function __construct(
		public int $fileId,
		public string $etag,
		public string $path,
		public string $name,
	) {
	}

	/** @return array{fileId: int, etag: string, path: string, name: string} */
	public function toArray(): array {
		return ['fileId' => $this->fileId, 'etag' => $this->etag, 'path' => $this->path, 'name' => $this->name];
	}
}
