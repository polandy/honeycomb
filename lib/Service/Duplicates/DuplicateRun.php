<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\BackgroundJob\HashLibraryFiles;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Hash\LibraryHashing;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\BackgroundJob\IJobList;
use OCP\IUser;

/** The library hashing of a user as the Duplicates page shows it: counts per phase, start and stop (DUPLICATES-003). */
final class DuplicateRun {
	/** The failed paths the status lists at most. */
	public const int FAILED_PATHS = 20;

	public function __construct(
		private SettingsService $settings,
		private LibraryHashing $hashing,
		private IJobList $jobs,
	) {
	}

	/**
	 * Where the hashing of the user's library roots stands, with the files that failed; a root that cannot be read counts nothing.
	 * @return array{state: string, done: int, total: int, failed: int, failedPaths: list<string>, phases: list<array{phase: string, done: int, total: int, failed: int}>}
	 * @throws \OCP\DB\Exception
	 */
	public function status(IUser $user): array {
		$totals = [];
		$paths = [];
		$running = false;
		foreach ($this->roots($user) as $root) {
			$running = $running || $this->jobs->has(HashLibraryFiles::class, self::job($user, $root));
			try {
				$progress = $this->hashing->progress($user, $root);
			} catch (InvalidRequestException|FolderNotReadableException) {
				continue;
			}
			foreach ($progress as $phase => $counts) {
				$totals[$phase] = [($totals[$phase][0] ?? 0) + $counts['done'], ($totals[$phase][1] ?? 0) + $counts['total'], ($totals[$phase][2] ?? 0) + count($counts['failedPaths'])];
				array_push($paths, ...$counts['failedPaths']);
			}
		}
		$phases = [];
		foreach ($totals as $phase => [$done, $total, $failed]) {
			$phases[] = ['phase' => $phase, 'done' => $done, 'total' => $total, 'failed' => $failed];
		}
		return [
			'state' => $running ? 'running' : 'idle',
			'done' => array_sum(array_column($phases, 'done')),
			'total' => array_sum(array_column($phases, 'total')),
			'failed' => array_sum(array_column($phases, 'failed')),
			'failedPaths' => array_slice(array_values(array_unique($paths)), 0, self::FAILED_PATHS),
			'phases' => $phases,
		];
	}

	/**
	 * Queues the hashing of each root that has none queued and answers the run.
	 * @return array{state: string, done: int, total: int, failed: int, failedPaths: list<string>, phases: list<array{phase: string, done: int, total: int, failed: int}>}
	 * @throws \OCP\DB\Exception
	 */
	public function start(IUser $user): array {
		foreach ($this->roots($user) as $root) {
			$job = self::job($user, $root);
			if (!$this->jobs->has(HashLibraryFiles::class, $job)) {
				$this->jobs->add(HashLibraryFiles::class, $job);
			}
		}
		return $this->status($user);
	}

	/**
	 * Removes the queued hashing of the roots, keeping where each stopped, and answers the run.
	 * @return array{state: string, done: int, total: int, failed: int, failedPaths: list<string>, phases: list<array{phase: string, done: int, total: int, failed: int}>}
	 * @throws \OCP\DB\Exception
	 */
	public function stop(IUser $user): array {
		foreach ($this->roots($user) as $root) {
			$this->jobs->remove(HashLibraryFiles::class, self::job($user, $root));
		}
		return $this->status($user);
	}

	/** @return list<string> */
	private function roots(IUser $user): array {
		/** @var mixed $roots */
		$roots = $this->settings->get($user)->libraryRoots ?? [];
		return is_array($roots) ? array_values(array_filter($roots, is_string(...))) : [];
	}

	/** @return array{userId: string, root: string} the argument `ScanLibraryFolders` queues the hashing with */
	private static function job(IUser $user, string $root): array {
		return ['userId' => $user->getUID(), 'root' => $root];
	}
}
