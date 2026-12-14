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
		$scanned = array_map(static fn (FolderRow $folder): int => $folder->folderId, $this->store->folders($userId));
		if (array_diff($ids, $scanned) !== []) {
			throw InvalidRequestException::because(Reason::BadFileId, 'a folder is not one of the last scan');
		}
		$runId = $this->random->generate(self::RUN_ID_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC);
		$this->store->startRun($userId, $runId, $ids, $this->time->getTime());
		return $this->answer($userId, $runId);
	}

	/**
	 * Records the tags to add, before the client writes them.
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
		return $this->answer($userId, $runId);
	}

	/**
	 * Marks the run's entries of the files removed.
	 * @return Run
	 * @throws TagRunNotFoundException
	 * @throws InvalidRequestException for no file or an id that is no integer
	 */
	public function removed(IUser $user, string $runId, mixed $fileIds): array {
		$userId = $user->getUID();
		$this->run($userId, $runId);
		$ids = self::integers($fileIds, self::MAX_ENTRIES);
		if ($ids === null) {
			throw InvalidRequestException::because(Reason::NotAList, 'fileIds is a list of 1 to ' . self::MAX_ENTRIES . ' integers');
		}
		$this->store->markRemoved($userId, $runId, $ids, $this->time->getTime());
		return $this->answer($userId, $runId);
	}

	/**
	 * A run with its entries.
	 * @return Run
	 * @throws TagRunNotFoundException
	 */
	public function get(IUser $user, string $runId): array {
		return $this->answer($user->getUID(), $runId);
	}

	/**
	 * The user's latest run, null without one.
	 * @return Run|null
	 */
	public function latest(IUser $user): ?array {
		$run = $this->store->latestRun($user->getUID());
		return $run === null ? null : $this->answer($user->getUID(), $run->runId);
	}

	/** @throws TagRunNotFoundException */
	private function run(string $userId, string $runId): TagRunRow {
		return $this->store->run($userId, $runId) ?? throw new TagRunNotFoundException($runId);
	}

	/** @return Run */
	private function answer(string $userId, string $runId): array {
		$run = $this->run($userId, $runId);
		return [
			'runId' => $run->runId,
			'folders' => $run->folderIds,
			'startedAt' => $run->startedAt,
			'entries' => array_map(static fn (LogEntry $e): array => ['folderId' => $e->folderId, 'fileId' => $e->fileId, 'tags' => $e->tags, 'action' => $e->action, 'recordedAt' => $e->recordedAt, 'removedAt' => $e->removedAt], $this->store->logEntries($userId, $runId)),
		];
	}

	private function entry(mixed $entry, TagRunRow $run, int $now): LogEntry {
		if (!is_array($entry)) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'an entry has folderId, fileId and tags');
		}
		$folderId = $entry['folderId'] ?? null;
		$fileId = $entry['fileId'] ?? null;
		$tags = self::tags($entry['tags'] ?? null);
		if (!is_int($folderId) || !is_int($fileId) || $tags === null) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'an entry has folderId, fileId and tags');
		}
		if (!in_array($folderId, $run->folderIds, true)) {
			throw InvalidRequestException::because(Reason::BadFileId, 'the folder is not part of the run');
		}
		return new LogEntry($folderId, $fileId, $tags, LogEntry::TAGGED, $now, null);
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
