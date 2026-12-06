<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One listed file as the file cache holds it: its path from the user's files, the user's permissions on its folder and whether it lies in the user's own storage. */
final readonly class ListedFile {
	public function __construct(
		public int $fileId,
		public string $path,
		public int $size,
		public int $mtime,
		public string $etag,
		public string $mime,
		public int $folderPermissions,
		public bool $own,
	) {
	}

	/** The file's name, the last segment of its path. */
	public function name(): string {
		return basename($this->path);
	}

	/** The path of the folder that holds the file. */
	public function folder(): string {
		return dirname($this->path);
	}
}
