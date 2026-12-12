<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** Keeps one orphaned-sidecar trash job per user as its whole state, read and written whole (XMP-009.25, ADR 0098). */
interface OrphanedTrashJobs {
	/**
	 * The user's stored job, null when there is none.
	 * @return ?array<array-key, mixed>
	 */
	public function load(string $userId): ?array;

	/**
	 * Replaces the user's job with `$job`.
	 * @param array<string, mixed> $job
	 */
	public function save(string $userId, array $job): void;

	/** Forgets the user's job; nothing happens when there is none. */
	public function delete(string $userId): void;

	/**
	 * The users that have a stored job.
	 * @return list<string>
	 */
	public function users(): array;
}
