<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\BackgroundJob\ComputeVisualHashes;
use OCA\Honeycomb\Domain\HashRunState;
use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\IUser;

/** The user's server hash runs: what they show and queuing a run of chosen folders (SERIES-011.10, SERIES-011.11). */
final class HashRuns {
	/** The most folders one request queues. */
	public const int QUEUE_LIMIT = 20;

	public function __construct(
		private UserFolderResolver $folders,
		private HashRunStates $states,
		private IJobList $jobs,
		private ITimeFactory $time,
	) {
	}

	/**
	 * The runs of the user, sorted by path, as the browser gets them.
	 * @return list<array<string, mixed>>
	 */
	public function list(IUser $user): array {
		return array_map(static fn (HashRunState $state): array => $state->toApi(), $this->states->all($user->getUID()));
	}

	/**
	 * The posted folders as absolute paths below the user's files.
	 * @return list<string>
	 * @throws InvalidRequestException for no folder, more than QUEUE_LIMIT or one that is not a string
	 */
	public static function paths(mixed $paths): array {
		if (!is_array($paths) || !array_is_list($paths) || $paths === [] || array_filter($paths, is_string(...)) !== $paths) {
			throw InvalidRequestException::because(Reason::BadValue, 'paths must be a list of folder paths');
		}
		if (count($paths) > self::QUEUE_LIMIT) {
			throw InvalidRequestException::because(Reason::TooMany, 'Expected at most ' . self::QUEUE_LIMIT . ' folders');
		}
		/** @var list<string> $paths */
		return array_values(array_unique(array_map(static fn (string $path): string => '/' . trim($path, '/'), $paths)));
	}

	/**
	 * Sets each folder pending and queues its run unless one is queued; every folder is checked first.
	 * @param list<string> $paths as `paths()` gives them
	 * @throws FolderNotFoundException for a path that is not the user's folder
	 * @throws FolderNotReadableException for a folder the user cannot read
	 */
	public function queue(IUser $user, array $paths): void {
		foreach ($paths as $path) {
			$this->folders->folder($user, $path);
		}
		$now = $this->time->getTime();
		foreach ($paths as $path) {
			$this->states->put($user->getUID(), new HashRunState($path, HashRunStatus::Pending, updatedAt: $now));
			$argument = ComputeVisualHashes::argument($user->getUID(), $path);
			if (!$this->jobs->has(ComputeVisualHashes::class, $argument)) {
				$this->jobs->add(ComputeVisualHashes::class, $argument);
			}
		}
	}
}
