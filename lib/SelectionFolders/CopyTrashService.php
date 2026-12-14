<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCA\Honeycomb\Service\Trash\TrashService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;

/**
 * Step 2: checks each pair again right before its copy moves, then moves the copies that pass to the trash bin through the shared trash service (SELFOLDERS-005, DELETE-001).
 * @psalm-import-type SentPair from TrashRequest
 * @psalm-type FileResult = array{fileId: int, result: string}
 * @psalm-type Answer = array{pairs: list<list<FileResult>>, freed: int}
 */
final readonly class CopyTrashService {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
		private OriginalReader $reader,
		private TrashService $trash,
		private OriginalsGuard $originals,
		private ITimeFactory $time,
	) {
	}

	/**
	 * Trashes the copies of the pairs that pass the re-check and answers each copy file in the order sent, with the bytes freed.
	 * @return Answer
	 * @throws InvalidRequestException for a malformed body; nothing is touched
	 * @throws \OCA\Honeycomb\Service\Safety\OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws \OCA\Honeycomb\Service\Trash\TrashBinDisabledException when the trash bin is off; nothing is touched
	 */
	public function trash(IUser $user, mixed $pairs): array {
		$sent = TrashRequest::parse($pairs);
		$this->originals->refuse();
		$scan = ScanState::of($this->store, $user->getUID(), array_map(static fn (array $pair): int => $pair['original']['fileId'], $sent));
		$checks = array_map(fn (array $pair): TrashCheck|PassedPair => $this->check($user, $scan, $pair), $sent);
		$passed = array_filter($checks, static fn (TrashCheck|PassedPair $check): bool => $check instanceof PassedPair);
		$results = $passed === [] ? [] : $this->trash->trash($user, array_map(static fn (int $index): array => $sent[$index]['copy'], array_keys($passed)));
		$answer = [];
		$freed = 0;
		$gone = [];
		foreach ($sent as $index => $pair) {
			$check = $checks[$index];
			if ($check instanceof TrashCheck) {
				$answer[] = array_map(static fn (array $file): array => ['fileId' => $file['fileId'], 'result' => $check->value], $pair['copy']);
				continue;
			}
			$files = array_shift($results) ?? [];
			$answer[] = array_map(static fn (array $file): array => ['fileId' => $file['fileId'], 'result' => $file['result']->value], $files);
			$trashed = array_column(array_filter($files, static fn (array $file): bool => $file['result'] === TrashResult::Trashed), 'fileId');
			$freed += $scan->size($trashed);
			if ($check->pair->copyPhotos !== [] && array_diff(array_map(static fn (FileRow $row): int => $row->fileId, $check->pair->copyPhotos), $trashed) === []) {
				$gone[] = $check;
			}
		}
		$this->record($user->getUID(), $gone);
		return ['pairs' => $answer, 'freed' => $freed];
	}

	/**
	 * Logs each copy moved as trashed in the run that tagged its original, and drops it from the scan.
	 * @param list<PassedPair> $gone
	 */
	private function record(string $userId, array $gone): void {
		foreach ($gone as $passed) {
			$this->store->logTags($userId, (string)$passed->entry->runId, [new LogEntry($passed->entry->folderId, $passed->copyId, [], LogEntry::TRASHED, $this->time->getTime(), null)]);
		}
		$this->store->forgetCopies($userId, array_map(static fn (PassedPair $passed): int => $passed->copyId, $gone));
	}

	/**
	 * The re-check of one pair, in the order of SELFOLDERS-005 *The server re-check*; the hashes are computed last, from the bytes now.
	 * @param SentPair $sent
	 */
	private function check(IUser $user, ScanState $scan, array $sent): TrashCheck|PassedPair {
		$pair = $scan->pairOf($sent['copy']);
		if ($pair === null) {
			return TrashCheck::NotInScan;
		}
		foreach ($sent['copy'] as $file) {
			if ($scan->etagOf($file['fileId']) !== $file['etag'] || $this->reader->current($user, $file['fileId'])?->etag !== $file['etag']) {
				return TrashCheck::CopyChanged;
			}
		}
		$trashable = $scan->trashable($pair);
		if ($trashable === null || $trashable->original->fileId !== $sent['original']['fileId']) {
			return TrashCheck::NotInScan;
		}
		$original = $this->reader->current($user, $sent['original']['fileId']);
		if ($original === null || $scan->inTickedFolder($original->path)) {
			return TrashCheck::OriginalMissing;
		}
		$entry = $scan->tagEntry($pair->folderId, $sent['original']['fileId']);
		if ($entry === null || array_diff($entry->tags, $this->reader->tags($user, $sent['original']['fileId'])) !== []) {
			return TrashCheck::NotTagged;
		}
		if ($original->etag !== $sent['original']['etag'] || !$this->unchanged($user, $trashable)) {
			return TrashCheck::OriginalChanged;
		}
		return new PassedPair($pair->copyId, $trashable, $entry);
	}

	/** Whether the original's bytes, or its pixels for a re-encoded pair, still equal the copy's, computed now (SELFOLDERS-005.6, 005.7). */
	private function unchanged(IUser $user, TrashablePair $pair): bool {
		if (!$pair->identical) {
			$copy = $pair->copyRendered();
			$now = $this->reader->pixelHash($user, $pair->original->fileId);
			return $copy !== null && $copy->hasPixelHash() && $now !== null && $now === $copy->pixelHash;
		}
		$hasRaw = array_filter($pair->copyPhotos, static fn (FileRow $row): bool => $row->role === FileRow::RAW) !== [];
		$originals = $hasRaw ? $pair->originalPhotos : [$pair->original];
		$now = array_filter(array_map(fn (FileRow $row): ?string => $this->reader->contentHash($user, $row->fileId), $originals), static fn (?string $hash): bool => $hash !== null);
		foreach ($hasRaw ? $pair->copyPhotos : [$pair->copyRendered()] as $copy) {
			if ($copy === null || $copy->contentHash === null || !in_array($copy->contentHash, $now, true)) {
				return false;
			}
		}
		return true;
	}
}
