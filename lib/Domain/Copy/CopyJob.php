<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** One stored copy job: what the start fixed, where it stands and a worker's lease (ADR 0111). */
final readonly class CopyJob {
	public function __construct(
		public int $id,
		public string $userId,
		/** The target folder as a path of the user's files with a leading `/`. */
		public string $target,
		public int $targetId,
		public CopyMode $mode,
		public CopyConflict $conflict,
		public bool $writeDecisions,
		public bool $permanent,
		public CopyJobState $state,
		public ?string $reason,
		public int $total,
		public int $createdAt,
		public int $updatedAt,
		public ?int $leaseUntil = null,
	) {
	}
}
