<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\UserRowStore;

/**
 * The photos of the user's one tag run and how each ended (ADR 0134).
 * @psalm-type Failed = array{fileId: int, path: string, reason: string}
 * @psalm-type Tally = array{removing: bool, total: int, done: int, failed: int, left: int}
 */
interface TagQueue extends UserRowStore {
	/** The most photos one run takes. */
	public const int MAX_PHOTOS = 50_000;

	/**
	 * Makes the photos those of a new run, in place of any other.
	 * @param list<QueuedPhoto> $photos
	 */
	public function fill(string $userId, string $runId, bool $removing, array $photos): void;

	/** @return list<QueuedPhoto> the next photos of the run that wait */
	public function next(string $userId, string $runId, int $limit): array;

	/** Notes that the photo is done, or why it failed and where it lies. */
	public function settle(string $userId, int $id, ?TagFailure $failure = null, string $path = ''): void;

	/** @return ?Tally how many photos the run has and how they ended; null for a run without one */
	public function tally(string $userId, string $runId): ?array;

	/** @return list<Failed> */
	public function failed(string $userId, string $runId): array;

	/** @return list<QueuedPhoto> the first photos of the run that did not end, waiting or left behind a retry */
	public function unended(string $userId, string $runId, int $limit): array;

	/** Lets the failed photos wait again but those that are gone, and leaves the ones no worker reached behind; false without one to try. */
	public function retry(string $userId, string $runId): bool;
}
