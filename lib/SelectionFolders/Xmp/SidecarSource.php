<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** A sidecar as read, with what the write checks it against. */
final readonly class SidecarSource {
	public function __construct(
		public string $path,
		public int $fileId,
		public string $etag,
		public int $size,
		public int $mtime,
		public string $bytes,
	) {
	}
}
