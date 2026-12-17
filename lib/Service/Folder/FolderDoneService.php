<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\DoneSkip;
use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\FolderDoneBatch;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\StatsMetric;
use OCA\Honeycomb\Domain\Store\FolderDoneStore;
use OCA\Honeycomb\Domain\Store\FolderSummaryStore;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Stats\StatsCount;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCA\Honeycomb\Service\Support\RetryOnConflict;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\Folder;
use OCP\IUser;

/** Marks a folder or a batch done and reopens them, counting each mark and the photos it decides (FOLDERS-006, STATS-001.99, ADR 0049, ADR 0060). */
final class FolderDoneService {
	private const string OWN_MOUNT = '';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private FolderDoneStore $store,
		private LibraryFiles $files,
		private FolderSummaryStore $summaries,
		private ITimeFactory $time,
		private StatsService $stats,
	) {
	}

	/**
	 * Marks the folder done by the user, replacing an earlier status and its kept RAWs unless `$rawsKept`, and counts it.
	 * @throws InvalidRequestException for a `$photos` that is no whole number from 0 or a `$rawsKept` that is no boolean
	 * @throws FolderNotFoundException when `$fileId` is no folder of the user's own files
	 * @throws FolderNotReadableException when the user may not read or rate the folder
	 * @throws \OCP\DB\Exception
	 */
	public function mark(IUser $user, int $fileId, mixed $photos, mixed $rawsKept = null): FolderDone {
		$photos = FolderDoneRequest::photos($photos);
		$rawsKept = FolderDoneRequest::rawsKept($rawsKept);
		if (!$this->rateable($this->photos->userFolder($user), $fileId)) {
			throw new FolderNotReadableException((string)$fileId);
		}
		$known = $this->store->find([$fileId]);
		$now = $this->time->getTime();
		$done = new FolderDone($fileId, $user->getUID(), $now, $photos, $rawsKept ? $now : null);
		RetryOnConflict::run(fn () => $this->store->put($done));
		$this->stats->countLazily($user, fn (): array => [
			new StatsCount(StatsMetric::FoldersDone, 1),
			new StatsCount(StatsMetric::PicturesDecided, $this->decided($user, [$fileId => $photos], $known, [$fileId => $done])),
		]);
		return $done;
	}

	/**
	 * Keeps every RAW of a folder already done, on its done row, so it leaves *RAWs to decide* until it is marked again (FOLDERS-006.23, ADR 0114).
	 * @throws InvalidRequestException with `conflict` when the folder is not done
	 * @throws FolderNotFoundException when `$fileId` is no folder of the user's own files
	 * @throws FolderNotReadableException when the user may not read or rate the folder
	 * @throws \OCP\DB\Exception
	 */
	public function keepRaws(IUser $user, int $fileId): FolderDone {
		if (!$this->rateable($this->photos->userFolder($user), $fileId)) {
			throw new FolderNotReadableException((string)$fileId);
		}
		$known = $this->store->find([$fileId])[$fileId] ?? null;
		if ($known === null) {
			throw InvalidRequestException::because(Reason::Conflict, 'The folder is not done');
		}
		$kept = new FolderDone($known->fileId, $known->userId, $known->doneAt, $known->photos, $this->time->getTime());
		RetryOnConflict::run(fn () => $this->store->put($kept));
		return $kept;
	}

	/**
	 * Removes the folder's status; a folder that is not done is no error.
	 * @throws FolderNotFoundException when `$fileId` is no folder of the user's own files
	 * @throws FolderNotReadableException when the user may not read or rate the folder
	 * @throws \OCP\DB\Exception
	 */
	public function reopen(IUser $user, int $fileId): void {
		$this->reopenAll($user, [$fileId]);
	}

	/**
	 * Marks the rateable folders of `$folders` done in one write; read-only and done folders keep their status.
	 * @throws InvalidRequestException for a malformed body, before any lookup
	 * @throws FolderNotFoundException when a folder is none of the user's own, and nothing is written
	 * @throws FolderNotReadableException when the user may not read a folder, and nothing is written
	 * @throws \OCP\DB\Exception
	 */
	public function markAll(IUser $user, mixed $folders): FolderDoneBatch {
		$marks = FolderDoneRequest::marks($folders);
		$userFolder = $this->photos->userFolder($user);
		$known = $this->store->find(array_keys($marks));
		$now = $this->time->getTime();
		$done = [];
		$skipped = [];
		foreach ($marks as $fileId => [$photos, $rawsKept]) {
			if (!$this->rateable($userFolder, $fileId)) {
				$skipped[$fileId] = DoneSkip::ReadOnly;
			} elseif (isset($known[$fileId])) {
				$skipped[$fileId] = DoneSkip::Done;
			} else {
				$done[] = new FolderDone($fileId, $user->getUID(), $now, $photos, $rawsKept ? $now : null);
			}
		}
		if ($done !== []) {
			RetryOnConflict::run(fn () => $this->store->put(...$done));
			$marked = array_combine(array_map(static fn (FolderDone $each): int => $each->fileId, $done), $done);
			$this->stats->countLazily($user, fn (): array => [
				new StatsCount(StatsMetric::FoldersDone, count($done)),
				new StatsCount(StatsMetric::PicturesDecided, $this->decided($user, array_map(static fn (FolderDone $each): int => $each->photos, $marked), [], $marked)),
			]);
		}
		return new FolderDoneBatch($done, $skipped);
	}

	/**
	 * Removes the status of each folder of `$fileIds` in one write; a folder that is not done is no error.
	 * @throws InvalidRequestException for a malformed body, before any lookup
	 * @throws FolderNotFoundException when a folder is none of the user's own, and nothing is written
	 * @throws FolderNotReadableException when the user may not read or rate a folder, and nothing is written
	 * @throws \OCP\DB\Exception
	 */
	public function reopenAll(IUser $user, mixed $fileIds): void {
		$fileIds = FolderDoneRequest::fileIds($fileIds);
		$userFolder = $this->photos->userFolder($user);
		foreach ($fileIds as $fileId) {
			if (!$this->rateable($userFolder, $fileId)) {
				throw new FolderNotReadableException((string)$fileId);
			}
		}
		$known = $this->store->find($fileIds);
		RetryOnConflict::run(fn () => $this->store->remove(...$fileIds));
		if ($known !== []) {
			$this->stats->countLazily($user, function () use ($user, $known): array {
				$summaries = $this->summaries->find(array_keys($known));
				$photos = array_map(static fn (FolderDone $done): int => ($summaries[$done->fileId] ?? $done)->photos, $known);
				return [new StatsCount(StatsMetric::PicturesDecided, $this->decided($user, $photos, $known, []))];
			});
		}
	}

	/**
	 * The photos of the folders, `$photos` each, that turn decided from the statuses `$before` to `$after`; negative for those turning undecided (FOLDERS-006.19).
	 * @param array<int, int> $photos by folder file id
	 * @param array<int, FolderDone> $before
	 * @param array<int, FolderDone> $after
	 */
	private function decided(IUser $user, array $photos, array $before, array $after): int {
		$decisions = FolderDecisions::of($this->files->decisionRows($user->getUID(), array_keys($photos)));
		$decided = 0;
		foreach ($photos as $fileId => $count) {
			$decided += FolderUndecided::of($count, $decisions[$fileId] ?? null, $before[$fileId] ?? null) - FolderUndecided::of($count, $decisions[$fileId] ?? null, $after[$fileId] ?? null);
		}
		return $decided;
	}

	/**
	 * Whether the user may rate `$fileId`, rechecked as a folder of the user's own storage they may read.
	 * @throws FolderNotFoundException
	 * @throws FolderNotReadableException
	 */
	private function rateable(Folder $userFolder, int $fileId): bool {
		$folder = $userFolder->getFirstNodeById($fileId);
		if (!$folder instanceof Folder || $folder->getMountPoint()->getMountType() !== self::OWN_MOUNT) {
			throw new FolderNotFoundException((string)$fileId);
		}
		if (!$folder->isReadable()) {
			throw new FolderNotReadableException((string)$fileId);
		}
		return $this->photos->folderRateable($folder);
	}
}
