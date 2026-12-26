<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyFileReason;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyNames;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;

/** Applies the job's conflict rule to the names a photo's copies would take in the target, at the photo's turn (MOVE-006.9–.12). */
final class ConflictCheck {
	/** The highest ` (n)` tried before the photo fails `exists`. */
	private const int MAX_SUFFIX = 999;
	private const int FIRST_SUFFIX = 2;
	/** @var array<int, array<int, true>> the source file ids by job, read once per job */
	private array $sources = [];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private TrashBinGuard $trashBin,
		private OriginalsGuard $originals,
		private CopyJobStore $store,
	) {
	}

	/** @param array<int|string, string> $wanted the names the copies would take, by key */
	public function plan(CopyJob $job, Folder $target, array $wanted): NamePlan {
		$same = self::sameNames($wanted);
		if ($same !== []) {
			return new NamePlan($wanted, refusals: array_fill_keys(array_keys($same), CopyFileReason::Exists));
		}
		$taken = array_filter($wanted, $target->nodeExists(...));
		if ($taken === []) {
			return new NamePlan($wanted);
		}
		return match ($job->conflict) {
			CopyConflict::Suffix => self::suffixed($target, $wanted),
			CopyConflict::Skip => new NamePlan($wanted, refusals: array_fill_keys(array_keys($taken), CopyFileReason::Exists), skip: true),
			CopyConflict::Replace => $this->replacing($job, $target, $wanted, $taken),
		};
	}

	/**
	 * The names two files of the photo would share, ignoring case; the copy is flat, so they meet in the target (MOVE-006.39).
	 * @param array<int|string, string> $wanted
	 * @return array<int|string, string>
	 */
	private static function sameNames(array $wanted): array {
		$folded = array_map(static fn (string $name): string => mb_strtolower($name, 'UTF-8'), $wanted);
		$counts = array_count_values($folded);
		return array_filter($folded, static fn (string $name): bool => $counts[$name] > 1);
	}

	/** @param array<int|string, string> $wanted */
	private static function suffixed(Folder $target, array $wanted): NamePlan {
		for ($n = self::FIRST_SUFFIX; $n <= self::MAX_SUFFIX; $n++) {
			$names = array_map(static fn (string $name): string => CopyNames::suffixed($name, $n), $wanted);
			if (array_filter($names, $target->nodeExists(...)) === []) {
				return new NamePlan($names);
			}
		}
		return new NamePlan($wanted, refusals: array_fill_keys(array_keys($wanted), CopyFileReason::Exists));
	}

	/**
	 * @param array<int|string, string> $wanted
	 * @param array<int|string, string> $taken
	 */
	private function replacing(CopyJob $job, Folder $target, array $wanted, array $taken): NamePlan {
		$replace = [];
		$forGood = [];
		$refusals = [];
		foreach ($taken as $key => $name) {
			try {
				$node = $target->get($name);
			} catch (NotFoundException) {
				continue;
			}
			if (!$node instanceof File || $this->store->hasCreated($job->id, $node->getId())) {
				$refusals[$key] = CopyFileReason::Exists;
				continue;
			}
			if (isset($this->sourcesOf($job->id)[$node->getId()])) {
				$refusals[$key] = CopyFileReason::Source;
				continue;
			}
			if (!$node->isDeletable()) {
				$refusals[$key] = CopyFileReason::NotPermitted;
				continue;
			}
			$refusal = $this->trashBin->refusal($job->userId, $node);
			if ($refusal !== null && !($job->permanent && $this->originals->permanentAllowed())) {
				$refusals[$key] = $refusal === TrashResult::TooLarge ? CopyFileReason::TooLarge : CopyFileReason::NoTrashBin;
				continue;
			}
			$replace[$key] = $node;
			$forGood[$key] = $refusal !== null;
		}
		return new NamePlan($wanted, $replace, $forGood, $refusals);
	}

	/** @return array<int, true> the job's source file ids, which a replace never trashes (MOVE-006.24) */
	private function sourcesOf(int $jobId): array {
		return $this->sources[$jobId] ??= array_fill_keys($this->store->sourceIds($jobId), true);
	}
}
