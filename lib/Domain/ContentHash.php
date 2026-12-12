<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The SHA-256 of one file version's bytes, with its size, for finding exact copies (ADR 0097). */
final readonly class ContentHash {
	public function __construct(
		public int $fileId,
		public string $etag,
		public int $size,
		/** 64 lower-case hex digits. */
		public string $sha256,
	) {
	}
}
