<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** A file in the user's trash bin: its file id, where it was, when it was deleted, and the trash bin's own item to restore it by (ADR 0089). */
final class TrashedFile {
	public function __construct(
		public int $fileId,
		public string $originalPath,
		public int $deletedAt,
		public object $handle,
	) {
	}
}
