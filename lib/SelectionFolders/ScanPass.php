<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A scan's pass and the search level it is at, stored together as `library:2` (ADR 0113). */
final readonly class ScanPass {
	private const string SEPARATOR = ':';

	public function __construct(
		public string $pass,
		public int $level,
	) {
	}

	/** The stored pass; the copies are read before level 1, a finished scan is at no level, and a pass stored without a level is at level 1. */
	public static function parse(string $stored): self {
		[$pass, $level] = array_pad(explode(self::SEPARATOR, $stored, 2), 2, '');
		if ($pass === FolderRow::DONE) {
			return new self($pass, 0);
		}
		return new self($pass, max(1, (int)$level));
	}

	/** The value stored in the folders' pass column. */
	public function stored(): string {
		return $this->pass === ScanService::LIBRARY || $this->pass === ScanService::MATCH ? $this->pass . self::SEPARATOR . $this->level : $this->pass;
	}
}
