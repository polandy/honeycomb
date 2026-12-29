<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** How far the reading ahead of a user is, and when it looks at the library again (SELFOLDERS-002.34, 002.45, ADR 0131). */
final readonly class ReadAheadState {
	public function __construct(
		public int $done,
		public int $total,
		public bool $complete,
		public int $nextAt,
		public bool $tooLarge = false,
		public string $pixelFormat = PixelHash::FORMAT,
	) {
	}

	/** The stored state; null for none or one that cannot be read. */
	public static function fromJson(string $json): ?self {
		/** @var mixed $state */
		$state = json_decode($json, true);
		if (!is_array($state) || !is_int($state['done'] ?? null) || !is_int($state['total'] ?? null) || !is_bool($state['complete'] ?? null) || !is_int($state['nextAt'] ?? null)) {
			return null;
		}
		return new self($state['done'], $state['total'], $state['complete'], $state['nextAt'], ($state['tooLarge'] ?? false) === true, is_string($state['pixels'] ?? null) ? $state['pixels'] : '');
	}

	/** Whether the pixel hashes it counted are of the current format; else they are taken again (SELFOLDERS-002.47). */
	public function hasCurrentPixels(): bool {
		return $this->pixelFormat === PixelHash::FORMAT;
	}

	/** The form `fromJson()` reads. */
	public function toJson(): string {
		return json_encode(['done' => $this->done, 'total' => $this->total, 'complete' => $this->complete, 'nextAt' => $this->nextAt, 'tooLarge' => $this->tooLarge, 'pixels' => $this->pixelFormat], JSON_THROW_ON_ERROR);
	}
}
