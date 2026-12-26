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
 * The run log of step 1: starts a run, records the tags before they are written and marks them removed (SELFOLDERS-004, ADR 0107).
 * @psalm-type Entry = array{folderId: int, fileId: int, tags: list<string>, action: string, recordedAt: int, removedAt: int|null}
 * @psalm-type Run = array{runId: string, folders: list<int>, startedAt: int, entries: list<Entry>}
 */
final readonly class TagRunService {
	public const int MAX_ENTRIES = 500;
	public const int MAX_TAGS = 4;
	private const int RUN_ID_LENGTH = 20;
	private const int TAG_LENGTH = 255;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
		private ITimeFactory $time,
		private ISecureRandom $random,
	) {
	}

	/**
	 * Starts a run over folders of the user's last scan; answers it.
	 * @return Run
	 * @throws InvalidRequestException for no folder, a repeated id or one the user has not scanned
	 */
	public function start(IUser $user, mixed $folders): array {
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
		$userId = $user->getUID();
		if (array_diff($ids, $this->scanned($userId)) !== []) {
			throw InvalidRequestException::because(Reason::BadFileId, 'a folder is not one of the last scan');
		}
		$runId = $this->random->generate(self::RUN_ID_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC);
		$this->store->startRun($userId, $runId, $ids, $this->time->getTime());
		return self::answer($this->run($userId, $runId), []);
	}

	/**
	 * Records the tags to add, before the client writes them, and the photos step 1 leaves as they are; answers the run with those entries.
	 * @return Run
	 * @throws TagRunNotFoundException
	 * @throws InvalidRequestException for no entry, more than 500, an empty tag list, a folder outside the run or a file that is no photo of the user
	 */
	public function log(IUser $user, string $runId, mixed $entries): array {
		$userId = $user->getUID();
		$run = $this->run($userId, $runId);
		if (!is_array($entries) || !array_is_list($entries) || $entries === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'entries is a non-empty list');
		}
		if (count($entries) > self::MAX_ENTRIES) {
			throw InvalidRequestException::because(Reason::TooMany, 'at most ' . self::MAX_ENTRIES . ' entries');
		}
		$now = $this->time->getTime();
		$rows = array_map(fn (mixed $entry): LogEntry => $this->entry($entry, $run, $now), $entries);
		$known = $this->store->photoFileIds($userId, array_map(static fn (LogEntry $row): int => $row->fileId, $rows));
		foreach ($rows as $row) {
			if (!in_array($row->fileId, $known, true)) {
				throw InvalidRequestException::notAPhoto($row->fileId);
			}
		}
		$this->store->logTags($userId, $runId, $rows);
		return self::answer($run, $rows);
	}

	/**
	 * Marks the open tag entries of the files for the folders removed, of any run; answers the run with those entries.
	 * @return Run
	 * @throws TagRunNotFoundException
	 * @throws InvalidRequestException for no file, no folder or an id that is no integer
	 */
	public function removed(IUser $user, string $runId, mixed $fileIds, mixed $folders): array {
		$userId = $user->getUID();
		$run = $this->run($userId, $runId);
		$files = self::integers($fileIds, self::MAX_ENTRIES);
		$folderIds = self::integers($folders, self::MAX_ENTRIES);
		if ($files === null || $folderIds === null) {
			throw InvalidRequestException::because(Reason::NotAList, 'fileIds and folders are lists of 1 to ' . self::MAX_ENTRIES . ' integers');
		}
		$now = $this->time->getTime();
		$open = array_filter($this->store->taggedEntries($userId, $files), static fn (LogEntry $entry): bool => in_array($entry->folderId, $folderIds, true));
		$this->store->markRemoved($userId, $folderIds, $files, $now);
		return self::answer($run, array_map(static fn (LogEntry $e): LogEntry => new LogEntry($e->folderId, $e->fileId, $e->tags, $e->action, $e->recordedAt, $now), array_values($open)));
	}

	/**
	 * A run with its entries.
	 * @return Run
	 * @throws TagRunNotFoundException
	 */
	public function get(IUser $user, string $runId): array {
		return self::answer($this->run($user->getUID(), $runId), $this->store->logEntries($user->getUID(), $runId));
	}

	/**
	 * The user's latest run with the open entries of every run for the folders of the last scan (ADR 0130), null without a run.
	 * @return Run|null
	 */
	public function latest(IUser $user): ?array {
		$userId = $user->getUID();
		$run = $this->store->latestRun($userId);
		return $run === null ? null : self::answer($run, $this->store->folderEntries($userId, $this->scanned($userId)));
	}

	/** @throws TagRunNotFoundException */
	private function run(string $userId, string $runId): TagRunRow {
		return $this->store->run($userId, $runId) ?? throw new TagRunNotFoundException($runId);
	}

	/** @return list<int> the folders of the user's last scan */
	private function scanned(string $userId): array {
		return array_map(static fn (FolderRow $folder): int => $folder->folderId, $this->store->folders($userId));
	}

	/**
	 * @param list<LogEntry> $entries
	 * @return Run
	 */
	private static function answer(TagRunRow $run, array $entries): array {
		return [
			'runId' => $run->runId,
			'folders' => $run->folderIds,
			'startedAt' => $run->startedAt,
			'entries' => array_map(static fn (LogEntry $e): array => ['folderId' => $e->folderId, 'fileId' => $e->fileId, 'tags' => $e->tags, 'action' => $e->action, 'recordedAt' => $e->recordedAt, 'removedAt' => $e->removedAt], $entries),
		];
	}

	private function entry(mixed $entry, TagRunRow $run, int $now): LogEntry {
		if (!is_array($entry)) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'an entry has folderId, fileId and tags');
		}
		$folderId = $entry['folderId'] ?? null;
		$fileId = $entry['fileId'] ?? null;
		$tags = self::tags($entry['tags'] ?? null);
		$action = $entry['action'] ?? LogEntry::TAGGED;
		if (!is_int($folderId) || !is_int($fileId) || $tags === null || ($action !== LogEntry::TAGGED && $action !== LogEntry::SKIPPED)) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'an entry has folderId, fileId and tags, and its action is tagged or skipped');
		}
		if (!in_array($folderId, $run->folderIds, true)) {
			throw InvalidRequestException::because(Reason::BadFileId, 'the folder is not part of the run');
		}
		return new LogEntry($folderId, $fileId, $tags, $action, $now, null);
	}

	/** @return list<int>|null the integers of a list of 1 to `$max`, null for anything else */
	private static function integers(mixed $list, int $max): ?array {
		if (!is_array($list) || !array_is_list($list) || $list === [] || count($list) > $max) {
			return null;
		}
		$ints = [];
		/** @var mixed $item */
		foreach ($list as $item) {
			if (!is_int($item)) {
				return null;
			}
			$ints[] = $item;
		}
		return $ints;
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
