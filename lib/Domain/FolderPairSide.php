<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One folder of a folder pair with its share of the pair's copies (DUPLICATES-008). */
final readonly class FolderPairSide implements \JsonSerializable {
	/** @param bool $locked whether its copies belong to *Selection folders* (DUPLICATES-006) */
	public function __construct(
		public int $folderId,
		public string $path,
		public FolderKind $kind,
		public bool $overridden,
		public int $pictures,
		public int $copies,
		public int $bytes,
		public bool $locked = false,
	) {
	}

	/** The side's copies in percent of its pictures, rounded down. */
	public function coverage(): int {
		return $this->pictures === 0 ? 0 : intdiv($this->copies * 100, $this->pictures);
	}

	/** Whether this side comes before `$other`: the lower keeper rank, a kind without rank last, then the lower path. */
	public function precedes(self $other): bool {
		return [$this->kind->rank() ?? PHP_INT_MAX, $this->path] < [$other->kind->rank() ?? PHP_INT_MAX, $other->path];
	}

	/** @return array{folderId: int, path: string, kind: string, overridden: bool, pictures: int, copies: int, bytes: int, coverage: int} */
	#[\Override]
	public function jsonSerialize(): array {
		return ['folderId' => $this->folderId, 'path' => $this->path, 'kind' => $this->kind->value, 'overridden' => $this->overridden, 'pictures' => $this->pictures, 'copies' => $this->copies, 'bytes' => $this->bytes, 'coverage' => $this->coverage()];
	}
}
