<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\StatsMetric;
use OCA\Honeycomb\Domain\Store\CleanupLogStore;
use OCA\Honeycomb\Service\Stats\StatsCount;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCP\IUser;

/** *Restore* of a cleanup run: its copies still in the trash bin come back through the picture restore, and the log learns each copy's end (DUPLICATES-006.18, ADR 0122). */
final readonly class CleanupRestore {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private CleanupLogStore $log,
		private RestoreService $restore,
		private StatsService $stats,
	) {
	}

	/**
	 * Restores the run's `trashed` copies, lead first, in chunks the restore takes, and counts the copies restored, gone and failed.
	 * @return array{restored: int, gone: int, failed: int}
	 * @throws CleanupRunNotFoundException for a run the user does not have
	 * @throws \OCA\Honeycomb\Service\Safety\OriginalsProtectedException
	 * @throws \OCA\Honeycomb\Service\Trash\TrashBinDisabledException
	 * @throws \OCP\DB\Exception
	 */
	public function restore(IUser $user, string $run): array {
		$entries = $this->log->run($user->getUID(), $run);
		if ($entries === []) {
			throw new CleanupRunNotFoundException('No cleanup run ' . $run);
		}
		$counts = ['restored' => 0, 'gone' => 0, 'failed' => 0];
		foreach (self::chunks(self::copies($entries)) as $chunk) {
			$answer = $this->restore->restore($user, array_map(static fn (array $copy): array => array_map(static fn (CleanupEntry $entry): int => $entry->fileId, $copy), $chunk));
			$marks = [CleanupState::Restored->value => [], CleanupState::Gone->value => []];
			foreach ($chunk as $index => $copy) {
				$results = array_column($answer[$index] ?? [], 'result', 'fileId');
				foreach ($copy as $entry) {
					$result = $results[$entry->fileId] ?? RestoreResult::Failed;
					if ($result === RestoreResult::Restored || $result === RestoreResult::NotInTrash) {
						$marks[$result === RestoreResult::Restored ? CleanupState::Restored->value : CleanupState::Gone->value][] = $entry->id;
					}
				}
				$end = self::endOf(array_values($results), count($copy));
				$counts[$end]++;
				$back = array_filter($copy, static fn (CleanupEntry $entry): bool => ($results[$entry->fileId] ?? null) === RestoreResult::Restored);
				$this->subtract($user, $back);
			}
			foreach ($marks as $state => $ids) {
				if ($ids !== []) {
					$this->log->mark($user->getUID(), $ids, CleanupState::from($state));
				}
			}
		}
		return $counts;
	}

	/**
	 * Takes the restored files off the removed duplicates of the day each was trashed on, and the copy off the day of its lead file when that came back (STATS-001.101).
	 * @param array<CleanupEntry> $back
	 */
	private function subtract(IUser $user, array $back): void {
		$days = [];
		foreach ($back as $entry) {
			$days[$entry->recordedAt] ??= ['files' => 0, 'bytes' => 0, 'copies' => 0];
			$days[$entry->recordedAt]['files']++;
			$days[$entry->recordedAt]['bytes'] += $entry->bytes;
		}
		foreach ($back as $entry) {
			if ($entry->fileId === $entry->leadId) {
				$days[$entry->recordedAt]['copies'] = 1;
			}
		}
		foreach ($days as $at => $sums) {
			$this->stats->countOn(
				$user,
				$at,
				new StatsCount(StatsMetric::DuplicatesRemovedFiles, -$sums['files']),
				new StatsCount(StatsMetric::DuplicatesRemovedBytes, -$sums['bytes']),
				new StatsCount(StatsMetric::DuplicatesRemovedPictures, -$sums['copies']),
			);
		}
	}

	/**
	 * How a copy ended: every file back, gone from the trash bin, or failed and kept for a later *Restore*.
	 * @param list<RestoreResult> $results
	 * @return 'restored'|'gone'|'failed'
	 */
	private static function endOf(array $results, int $files): string {
		$restored = count(array_filter($results, static fn (RestoreResult $result): bool => $result === RestoreResult::Restored));
		if ($restored === $files) {
			return 'restored';
		}
		return $restored === 0 && in_array(RestoreResult::NotInTrash, $results, true) ? 'gone' : 'failed';
	}

	/**
	 * The run's copies still in the trash bin, each its files with the lead first.
	 * @param list<CleanupEntry> $entries
	 * @return list<non-empty-list<CleanupEntry>>
	 */
	private static function copies(array $entries): array {
		$copies = [];
		foreach ($entries as $entry) {
			if ($entry->state === CleanupState::Trashed) {
				$copies[$entry->leadId][] = $entry;
			}
		}
		return array_values(array_map(static function (array $files): array {
			usort($files, static fn (CleanupEntry $a, CleanupEntry $b): int => [$a->fileId !== $a->leadId, $a->id] <=> [$b->fileId !== $b->leadId, $b->id]);
			return $files;
		}, $copies));
	}

	/**
	 * The copies in chunks of at most `Limits::REQUEST_FILES` files.
	 * @param list<non-empty-list<CleanupEntry>> $copies
	 * @return list<list<non-empty-list<CleanupEntry>>>
	 */
	private static function chunks(array $copies): array {
		$chunks = [];
		$chunk = [];
		$files = 0;
		foreach ($copies as $copy) {
			if ($chunk !== [] && $files + count($copy) > Limits::REQUEST_FILES) {
				$chunks[] = $chunk;
				$chunk = [];
				$files = 0;
			}
			$chunk[] = $copy;
			$files += count($copy);
		}
		return $chunk === [] ? $chunks : [...$chunks, $chunk];
	}
}
