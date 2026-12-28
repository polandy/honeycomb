<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\Xmp\TagChange;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;

/** Tags one photo of a run or takes the run's tags off it; the log names a tag before it is written (ADR 0107), so a run broken off in between goes on without a second entry. */
final readonly class PhotoTagger {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private PhotoSidecars $sidecars,
		private ScanStore $store,
		private ITimeFactory $time,
	) {
	}

	/**
	 * Adds the tags the photo misses; one that misses none is logged as left as it was.
	 * @throws PhotoNotTaggedException
	 */
	public function tag(IUser $user, string $runId, QueuedPhoto $queued, FolderFiles $files): void {
		$userId = $user->getUID();
		$entries = array_filter($this->store->fileEntries($userId, [$queued->fileId]), static fn (LogEntry $entry): bool => $entry->folderId === $queued->folderId && $entry->action !== LogEntry::TRASHED);
		try {
			$photo = $this->sidecars->open($user, $queued->fileId, $files);
		} catch (PhotoNotTaggedException $failure) {
			$this->logSkipped($userId, $runId, $queued, $entries);
			throw $failure;
		}
		$missing = array_values(array_diff($queued->tags, $photo->plan->tags()));
		$ofRun = array_filter($entries, static fn (LogEntry $entry): bool => $entry->runId === $runId && $entry->action === LogEntry::TAGGED);
		$logged = array_merge(...array_map(static fn (LogEntry $entry): array => $entry->tags, array_values($ofRun)));
		if (array_diff($missing, $logged) !== []) {
			$this->store->logTags($userId, $runId, [new LogEntry($queued->folderId, $queued->fileId, $missing, LogEntry::TAGGED, $this->time->getTime(), null)]);
		}
		// Logged by this run already: it broke off before or between the photo's sidecars.
		$added = array_values(array_filter($queued->tags, static fn (string $tag): bool => in_array($tag, $missing, true) || in_array($tag, $logged, true)));
		if ($added === []) {
			$this->logSkipped($userId, $runId, $queued, $entries);
			return;
		}
		$this->sidecars->save($user, $photo, new TagChange($added, []), $files);
	}

	/**
	 * Takes the tags off the photo and marks its log entries for the run's folders removed, those of a photo that is gone too.
	 * @param list<int> $folderIds
	 * @throws PhotoNotTaggedException also for a gone photo the scan still names
	 */
	public function untag(IUser $user, array $folderIds, QueuedPhoto $queued, FolderFiles $files): void {
		$gone = null;
		try {
			$photo = $this->sidecars->open($user, $queued->fileId, $files);
			$held = array_values(array_intersect($queued->tags, $photo->plan->tags()));
			if ($held !== []) {
				$this->sidecars->save($user, $photo, new TagChange([], $held), $files);
			}
		} catch (PhotoNotTaggedException $failure) {
			if ($failure->failure !== TagFailure::Missing) {
				throw $failure;
			}
			$gone = $failure;
		}
		$this->store->markRemoved($user->getUID(), $folderIds, [$queued->fileId], $this->time->getTime());
		if ($gone !== null && $this->store->rows($user->getUID(), [$queued->fileId]) !== []) {
			throw $gone;
		}
	}

	/**
	 * Logs once that step 1 handled the photo and left it as it was (ADR 0130).
	 * @param array<int, LogEntry> $entries the photo's open entries
	 */
	private function logSkipped(string $userId, string $runId, QueuedPhoto $queued, array $entries): void {
		if ($entries === []) {
			$this->store->logTags($userId, $runId, [new LogEntry($queued->folderId, $queued->fileId, $queued->tags, LogEntry::SKIPPED, $this->time->getTime(), null)]);
		}
	}
}
