<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Security\ISecureRandom;

/**
 * Prepares the tag runs of step 1 and *Remove these tags*, and answers the run log (SELFOLDERS-004, ADR 0107, ADR 0134).
 * @psalm-type Entry = array{folderId: int, fileId: int, tags: list<string>, action: string, recordedAt: int, removedAt: int|null}
 * @psalm-type Run = array{runId: string, folders: list<int>, startedAt: int, entries: list<Entry>}
 */
final readonly class TagRunService {
	public const int MAX_TAGS = 4;
	private const int RUN_ID_LENGTH = 20;
	private const int TAG_LENGTH = 255;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
		private TagQueue $queue,
		private ITimeFactory $time,
		private ISecureRandom $random,
	) {
	}

	/**
	 * Fixes which photo gets which tags and answers the id of the run.
	 * @throws InvalidRequestException for a malformed body, a folder the user has not scanned or a file that is no photo of the scan; nothing is stored
	 */
	public function tagging(IUser $user, mixed $folders, mixed $targets): string {
		$userId = $user->getUID();
		$folderIds = $this->folders($userId, $folders);
		if (!is_array($targets) || !array_is_list($targets) || $targets === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'targets is a non-empty list');
		}
		if (count($targets) > TagQueue::MAX_PHOTOS) {
			throw InvalidRequestException::because(Reason::TooMany, 'at most ' . TagQueue::MAX_PHOTOS . ' targets');
		}
		$photos = array_map(static fn (mixed $target): QueuedPhoto => self::target($target, $folderIds), $targets);
		$known = array_fill_keys($this->store->photoFileIds($userId, array_map(static fn (QueuedPhoto $photo): int => $photo->fileId, $photos)), true);
		foreach ($photos as $photo) {
			if (!isset($known[$photo->fileId])) {
				throw InvalidRequestException::notAPhoto($photo->fileId);
			}
		}
		return $this->queued($userId, $folderIds, false, $photos);
	}

	/**
	 * Fixes which tags leave which photo: those the log holds for the folders, but none another folder still holds; answers the id of the run.
	 * @throws InvalidRequestException for a folder the user has not scanned or when the log holds no tag for them
	 */
	public function removal(IUser $user, mixed $folders): string {
		$userId = $user->getUID();
		$folderIds = $this->folders($userId, $folders);
		$own = array_filter($this->store->folderEntries($userId, $folderIds), static fn (LogEntry $entry): bool => $entry->action === LogEntry::TAGGED);
		if ($own === []) {
			throw InvalidRequestException::because(Reason::BadValue, 'the log holds no tag for the folders');
		}
		$folderOf = $tags = $kept = [];
		foreach ($this->store->taggedEntries($userId, array_values(array_unique(array_map(static fn (LogEntry $entry): int => $entry->fileId, $own)))) as $entry) {
			if (in_array($entry->folderId, $folderIds, true)) {
				$folderOf[$entry->fileId] ??= $entry->folderId;
				$tags[$entry->fileId] = [...($tags[$entry->fileId] ?? []), ...$entry->tags];
			} else {
				$kept[$entry->fileId] = [...($kept[$entry->fileId] ?? []), ...$entry->tags];
			}
		}
		$photos = array_map(static fn (int $fileId, int $folderId): QueuedPhoto => new QueuedPhoto($folderId, $fileId, array_values(array_unique(array_diff($tags[$fileId], $kept[$fileId] ?? [])))), array_keys($folderOf), $folderOf);
		return $this->queued($userId, $folderIds, true, $photos);
	}

	/**
	 * The user's latest run with the open entries of every run for the folders of the last scan (ADR 0130), null without a run.
	 * @return Run|null
	 */
	public function latest(IUser $user): ?array {
		$userId = $user->getUID();
		$run = $this->store->latestRun($userId);
		return $run === null ? null : [
			'runId' => $run->runId,
			'folders' => $run->folderIds,
			'startedAt' => $run->startedAt,
			'entries' => array_map(static fn (LogEntry $e): array => ['folderId' => $e->folderId, 'fileId' => $e->fileId, 'tags' => $e->tags, 'action' => $e->action, 'recordedAt' => $e->recordedAt, 'removedAt' => $e->removedAt], $this->store->folderEntries($userId, $this->scanned($userId))),
		];
	}

	/**
	 * Stores the run and its photos.
	 * @param list<int> $folderIds
	 * @param list<QueuedPhoto> $photos
	 */
	private function queued(string $userId, array $folderIds, bool $removing, array $photos): string {
		$runId = $this->random->generate(self::RUN_ID_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC);
		$this->queue->fill($userId, $runId, $removing, $photos);
		$this->store->startRun($userId, $runId, $folderIds, $this->time->getTime());
		return $runId;
	}

	/** @return non-empty-list<int> the ids of folders of the user's last scan */
	private function folders(string $userId, mixed $folders): array {
		if (!is_array($folders) || !array_is_list($folders) || $folders === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'folders is a non-empty list');
		}
		$ids = [];
		foreach ($folders as $id) {
			if (!is_int($id) || in_array($id, $ids, true)) {
				throw InvalidRequestException::because(Reason::BadFileId, 'a folder id is an integer, listed once');
			}
			$ids[] = $id;
		}
		if (array_diff($ids, $this->scanned($userId)) !== []) {
			throw InvalidRequestException::because(Reason::BadFileId, 'a folder is not one of the last scan');
		}
		return $ids;
	}

	/** @return list<int> the folders of the user's last scan */
	private function scanned(string $userId): array {
		return array_map(static fn (FolderRow $folder): int => $folder->folderId, $this->store->folders($userId));
	}

	/** @param list<int> $folderIds */
	private static function target(mixed $target, array $folderIds): QueuedPhoto {
		$folderId = is_array($target) ? $target['folderId'] ?? null : null;
		$fileId = is_array($target) ? $target['fileId'] ?? null : null;
		$tags = is_array($target) ? self::tags($target['tags'] ?? null) : null;
		if (!is_int($folderId) || !is_int($fileId) || $tags === null) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'a target has folderId, fileId and 1 to ' . self::MAX_TAGS . ' tags');
		}
		if (!in_array($folderId, $folderIds, true)) {
			throw InvalidRequestException::because(Reason::BadFileId, 'the folder is not part of the run');
		}
		return new QueuedPhoto($folderId, $fileId, $tags);
	}

	/** @return list<string>|null the tags of a list of 1 to 4 non-blank texts, null for anything else */
	private static function tags(mixed $list): ?array {
		if (!is_array($list) || !array_is_list($list) || $list === [] || count($list) > self::MAX_TAGS) {
			return null;
		}
		$tags = [];
		/** @var mixed $tag */
		foreach ($list as $tag) {
			if (!is_string($tag) || trim($tag) === '' || mb_strlen($tag) > self::TAG_LENGTH) {
				return null;
			}
			$tags[] = $tag;
		}
		return $tags;
	}
}
