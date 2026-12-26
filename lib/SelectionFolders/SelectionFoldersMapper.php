<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Db\InsertStatements;
use OCA\Honeycomb\Db\UserRowQueries;
use OCP\DB\QueryBuilder\IParameter;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The module's tables `honeycomb_selfolders_*` (ADR 0104); the run log is ADR 0107. */
final class SelectionFoldersMapper implements ScanStore {
	use FileRowColumns;
	use FileRowReads;
	use UserRowQueries;

	private const string FOLDERS = 'honeycomb_selfolders_folders';
	private const string FILES = 'honeycomb_selfolders_files';
	private const string PAIRS = 'honeycomb_selfolders_pairs';
	private const string LOG = 'honeycomb_selfolders_log';
	private const string RUN = 'run';
	private const string LIST_SEPARATOR = ',';
	/** Ids per `IN` list, below every database's limit. */
	private const int CHUNK = 500;

	private readonly ReadAheadStore $ahead;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(IDBConnection $db) {
		$this->db = $db;
		$this->ahead = new ReadAheadMapper($db);
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		foreach ([self::FOLDERS, self::FILES, self::PAIRS, self::LOG] as $table) {
			$this->deleteUserRows($table, $userId);
		}
	}

	#[\Override]
	public function folders(string $userId): array {
		$folders = [];
		foreach ($this->userRows(self::FOLDERS, $userId) as $row) {
			$folders[] = new FolderRow((int)$row['folder_id'], (string)$row['path'], (bool)($row['included'] ?? true), self::text($row['trip']), (string)$row['scan_id'], (string)$row['scan_pass'], (int)$row['started_at'], self::integer($row['scanned_at']), (bool)$row['stopped'], self::text($row['kind']), self::integer($row['worked_at']));
		}
		usort($folders, static fn (FolderRow $a, FolderRow $b): int => FolderPathOrder::compare($a->path, $b->path));
		return $folders;
	}

	#[\Override]
	public function startScan(string $userId, string $scanId, array $folders, int $now): void {
		$this->db->beginTransaction();
		try {
			$kept = [];
			foreach ($this->folders($userId) as $folder) {
				$kept[$folder->folderId] = $folder;
			}
			$this->deleteWhere(self::FOLDERS, $userId, 'folder_id', array_values(array_diff(array_keys($kept), array_keys($folders))));
			foreach ($folders as $folderId => $path) {
				$values = ['path' => $path, 'scan_id' => $scanId, 'scan_pass' => ScanService::COPIES, 'started_at' => $now, 'scanned_at' => null, 'stopped' => false, 'worked_at' => $now];
				if (isset($kept[$folderId])) {
					$this->update(self::FOLDERS, $userId, 'folder_id', $folderId, $values);
				} else {
					$this->insert(self::FOLDERS, ['user_id' => $userId, 'folder_id' => $folderId, 'included' => true, ...$values]);
				}
			}
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	#[\Override]
	public function setPass(string $userId, string $scanId, string $pass, ?int $scannedAt, int $now): void {
		$this->update(self::FOLDERS, $userId, 'scan_id', $scanId, ['scan_pass' => $pass, 'scanned_at' => $scannedAt, 'worked_at' => $now]);
	}

	#[\Override]
	public function stop(string $userId, string $scanId): void {
		$this->update(self::FOLDERS, $userId, 'scan_id', $scanId, ['stopped' => true]);
	}

	#[\Override]
	public function updateFolder(string $userId, int $folderId, ?bool $included, ?string $trip, ?string $kind = null): bool {
		$values = array_filter(['included' => $included, 'trip' => $trip, 'kind' => $kind], static fn (mixed $value): bool => $value !== null);
		if ($values === [] || !$this->exists(self::FOLDERS, $userId, 'folder_id', $folderId)) {
			return false;
		}
		$this->update(self::FOLDERS, $userId, 'folder_id', $folderId, $values);
		return true;
	}

	#[\Override]
	public function files(string $userId): array {
		$files = array_map(self::fileRow(...), $this->userRows(self::FILES, $userId));
		usort($files, static fn (FileRow $a, FileRow $b): int => $a->fileId <=> $b->fileId);
		return $files;
	}

	#[\Override]
	public function filled(string $userId, array $rows): array {
		$ahead = $this->ahead->find($userId, array_map(static fn (FileRow $row): int => $row->fileId, $rows));
		return array_map(static fn (FileRow $row): FileRow => isset($ahead[$row->fileId]) ? $row->filledFrom($ahead[$row->fileId]->withoutFailures()) : $row, $rows);
	}

	#[\Override]
	public function replaceFiles(string $userId, array $rows): void {
		$listed = [];
		foreach ($rows as $row) {
			$listed[$row->fileId] = $row;
		}
		$this->db->beginTransaction();
		try {
			$this->deleteWhere(self::FILES, $userId, 'file_id', array_values(array_filter($this->fileIds($userId), static fn (int $fileId): bool => !isset($listed[$fileId]))));
			// In blocks, so the memory does not hold the listed, the stored and the read ahead rows of the library at once.
			foreach (array_chunk($listed, self::CHUNK) as $chunk) {
				$this->replaceChunk($userId, $chunk);
			}
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	/** @param list<FileRow> $listed */
	private function replaceChunk(string $userId, array $listed): void {
		$old = [];
		foreach ($this->rows($userId, array_map(static fn (FileRow $row): int => $row->fileId, $listed)) as $row) {
			$old[$row->fileId] = $row;
		}
		$kept = $this->filled($userId, array_map(static fn (FileRow $row): FileRow => isset($old[$row->fileId]) ? $row->filledFrom($old[$row->fileId]) : $row, $listed));
		$changed = array_values(array_filter($kept, static fn (FileRow $row): bool => !isset($old[$row->fileId]) || self::fileValues($row) !== self::fileValues($old[$row->fileId])));
		$this->deleteWhere(self::FILES, $userId, 'file_id', array_values(array_intersect(array_map(static fn (FileRow $row): int => $row->fileId, $changed), array_keys($old))));
		$this->insertFiles($userId, $changed);
	}

	#[\Override]
	public function saveFiles(string $userId, array $rows): void {
		$this->db->beginTransaction();
		try {
			foreach ($rows as $row) {
				$this->update(self::FILES, $userId, 'file_id', $row->fileId, self::fileValues($row));
			}
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	#[\Override]
	public function pairs(string $userId): array {
		$pairs = [];
		foreach ($this->userRows(self::PAIRS, $userId) as $row) {
			$originals = self::text($row['originals']);
			$pairs[] = new PairRow((int)$row['copy_id'], (int)$row['folder_id'], (string)$row['scan_id'], MatchRule::tryFrom((string)$row['rule']), $originals === null ? [] : array_map('intval', explode(self::LIST_SEPARATOR, $originals)), self::text($row['pixels']), (bool)$row['excluded'], (bool)$row['not_a_copy']);
		}
		usort($pairs, static fn (PairRow $a, PairRow $b): int => $a->copyId <=> $b->copyId);
		return $pairs;
	}

	#[\Override]
	public function savePair(string $userId, PairRow $pair): void {
		$values = ['folder_id' => $pair->folderId, 'scan_id' => $pair->scanId, 'rule' => $pair->rule?->value, 'originals' => $pair->originals === [] ? null : implode(self::LIST_SEPARATOR, $pair->originals), 'pixels' => $pair->pixels];
		if ($this->exists(self::PAIRS, $userId, 'copy_id', $pair->copyId)) {
			$this->update(self::PAIRS, $userId, 'copy_id', $pair->copyId, $values);
			return;
		}
		$this->insert(self::PAIRS, ['user_id' => $userId, 'copy_id' => $pair->copyId, 'excluded' => false, 'not_a_copy' => false, ...$values]);
	}

	#[\Override]
	public function keepPairs(string $userId, array $copyIds): void {
		$known = array_map(static fn (PairRow $pair): int => $pair->copyId, $this->pairs($userId));
		$this->deleteWhere(self::PAIRS, $userId, 'copy_id', array_values(array_diff($known, $copyIds)));
	}

	#[\Override]
	public function setPairFlags(string $userId, int $copyId, ?bool $excluded, ?bool $notACopy): bool {
		$values = array_filter(['excluded' => $excluded, 'not_a_copy' => $notACopy], static fn (mixed $value): bool => $value !== null);
		if ($values === [] || !$this->exists(self::PAIRS, $userId, 'copy_id', $copyId)) {
			return false;
		}
		$this->update(self::PAIRS, $userId, 'copy_id', $copyId, $values);
		return true;
	}

	#[\Override]
	public function startRun(string $userId, string $runId, array $folderIds, int $now): void {
		$this->insert(self::LOG, ['user_id' => $userId, 'run_id' => $runId, 'folder_id' => 0, 'file_id' => 0, 'tags' => json_encode($folderIds, JSON_THROW_ON_ERROR), 'action' => self::RUN, 'recorded_at' => $now, 'removed_at' => null]);
	}

	#[\Override]
	public function run(string $userId, string $runId): ?TagRunRow {
		foreach ($this->runRows($userId, $runId) as $row) {
			return self::runRow($row);
		}
		return null;
	}

	#[\Override]
	public function latestRun(string $userId): ?TagRunRow {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from(self::LOG)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('action', $query->createNamedParameter(self::RUN)))
			->orderBy('id', 'DESC')->setMaxResults(1);
		$result = $query->executeQuery();
		$row = $result->fetch();
		$result->closeCursor();
		return is_array($row) ? self::runRow($row) : null;
	}

	#[\Override]
	public function logTags(string $userId, string $runId, array $entries): void {
		$this->db->beginTransaction();
		try {
			foreach ($entries as $entry) {
				$this->insert(self::LOG, ['user_id' => $userId, 'run_id' => $runId, 'folder_id' => $entry->folderId, 'file_id' => $entry->fileId, 'tags' => json_encode($entry->tags, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'action' => $entry->action, 'recorded_at' => $entry->recordedAt, 'removed_at' => null]);
			}
			$this->db->commit();
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	#[\Override]
	public function markRemoved(string $userId, array $folderIds, array $fileIds, int $now): void {
		foreach (array_chunk($fileIds, self::CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->update(self::LOG)->set('removed_at', $query->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->in('folder_id', $query->createNamedParameter($folderIds, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($query->expr()->eq('action', $query->createNamedParameter(LogEntry::TAGGED)))
				->andWhere($query->expr()->isNull('removed_at'))
				->andWhere($query->expr()->in('file_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$query->executeStatement();
		}
	}

	#[\Override]
	public function logEntries(string $userId, string $runId): array {
		$entries = [];
		foreach ($this->runRows($userId, $runId) as $row) {
			if ($row['action'] !== self::RUN) {
				$entries[] = new LogEntry((int)$row['folder_id'], (int)$row['file_id'], self::tagList($row['tags']), (string)$row['action'], (int)$row['recorded_at'], self::integer($row['removed_at']));
			}
		}
		return $entries;
	}

	#[\Override]
	public function photoFileIds(string $userId, array $fileIds): array {
		$found = [];
		foreach (array_chunk(array_values(array_unique($fileIds)), self::CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('file_id')->from(self::FILES)
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->in('file_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$result = $query->executeQuery();
			foreach ($result->fetchAll() as $row) {
				$found[] = (int)$row['file_id'];
			}
			$result->closeCursor();
		}
		return $found;
	}

	#[\Override]
	public function taggedEntries(string $userId, array $fileIds): array {
		return array_values(array_filter($this->openEntries($userId, 'file_id', $fileIds), static fn (LogEntry $entry): bool => $entry->action === LogEntry::TAGGED));
	}

	#[\Override]
	public function folderEntries(string $userId, array $folderIds): array {
		return $this->openEntries($userId, 'folder_id', $folderIds);
	}

	#[\Override]
	public function trashedFolders(string $userId): array {
		$query = $this->db->getQueryBuilder();
		$query->selectDistinct('folder_id')->from(self::LOG)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('action', $query->createNamedParameter(LogEntry::TRASHED)))
			->orderBy('folder_id', 'ASC');
		$result = $query->executeQuery();
		$ids = array_map(static fn (array $row): int => (int)$row['folder_id'], $result->fetchAll());
		$result->closeCursor();
		return $ids;
	}

	#[\Override]
	public function forgetCopies(string $userId, array $copyIds): void {
		if ($copyIds === []) {
			return;
		}
		$this->db->beginTransaction();
		try {
			$this->deleteWhere(self::PAIRS, $userId, 'copy_id', $copyIds);
			foreach (array_chunk($copyIds, self::CHUNK) as $chunk) {
				$query = $this->db->getQueryBuilder();
				$query->delete(self::FILES)
					->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
					->andWhere($query->expr()->eq('kind', $query->createNamedParameter(FileRow::COPY)))
					->andWhere($query->expr()->in('picture_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
				$query->executeStatement();
			}
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	#[\Override]
	public function forgetFolder(string $userId, int $folderId): void {
		$this->db->beginTransaction();
		try {
			foreach ([self::PAIRS, self::FILES, self::FOLDERS] as $table) {
				$this->deleteWhere($table, $userId, 'folder_id', [$folderId]);
			}
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	/**
	 * @param 'file_id'|'folder_id' $column
	 * @param list<int> $ids
	 * @return list<LogEntry> the entries of any run with one of the ids that are not removed, in the order recorded
	 */
	private function openEntries(string $userId, string $column, array $ids): array {
		$entries = [];
		foreach (array_chunk(array_values(array_unique($ids)), self::CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('*')->from(self::LOG)
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->neq('action', $query->createNamedParameter(self::RUN)))
				->andWhere($query->expr()->isNull('removed_at'))
				->andWhere($query->expr()->in($column, $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->orderBy('id', 'ASC');
			$result = $query->executeQuery();
			foreach ($result->fetchAll() as $row) {
				$entries[(int)$row['id']] = new LogEntry((int)$row['folder_id'], (int)$row['file_id'], self::tagList($row['tags']), (string)$row['action'], (int)$row['recorded_at'], null, (string)$row['run_id']);
			}
			$result->closeCursor();
		}
		ksort($entries);
		return array_values($entries);
	}

	/** @return list<array<string, mixed>> the run's rows, its header first */
	private function runRows(string $userId, string $runId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from(self::LOG)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('run_id', $query->createNamedParameter($runId)))
			->orderBy('id', 'ASC');
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		return $rows;
	}

	/** @param array<string, mixed> $row */
	private static function runRow(array $row): TagRunRow {
		return new TagRunRow((string)$row['run_id'], array_map(intval(...), self::tagList($row['tags'])), (int)$row['recorded_at']);
	}

	/** @return list<string> */
	private static function tagList(mixed $json): array {
		/** @var mixed $list */
		$list = json_decode((string)$json, true, 8, JSON_THROW_ON_ERROR);
		return is_array($list) ? array_values(array_map(strval(...), $list)) : [];
	}

	/** @return list<array<string, mixed>> */
	private function userRows(string $table, string $userId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from($table)->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)));
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		return $rows;
	}

	/** @param array<string, mixed> $values */
	private function insert(string $table, array $values): void {
		$query = $this->db->getQueryBuilder();
		$query->insert($table);
		/** @var mixed $value */
		foreach ($values as $column => $value) {
			$query->setValue($column, self::parameter($query, $value));
		}
		$query->executeStatement();
	}

	/**
	 * Inserts many rows with few statements: a first scan lists the whole library.
	 * @param list<FileRow> $rows
	 */
	private function insertFiles(string $userId, array $rows): void {
		$types = ['user_id' => IQueryBuilder::PARAM_STR, ...array_fill_keys(array_keys(self::fileValues(FileRow::listed(0, '', 0, null, '', 0, '', ''))), IQueryBuilder::PARAM_STR)];
		$types = [...$types, ...array_fill_keys(['file_id', 'picture_id', 'folder_id', 'size'], IQueryBuilder::PARAM_INT), 'unreadable' => IQueryBuilder::PARAM_BOOL];
		$values = array_map(static fn (FileRow $row): array => ['user_id' => $userId] + self::fileValues($row), $rows);
		$this->insertRows(new InsertStatements(self::FILES, $types), $values);
	}

	private function exists(string $table, string $userId, string $keyColumn, int $key): bool {
		$query = $this->db->getQueryBuilder();
		$query->select('id')->from($table)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq($keyColumn, $query->createNamedParameter($key, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);
		$result = $query->executeQuery();
		$found = $result->fetch() !== false;
		$result->closeCursor();
		return $found;
	}

	/** @param array<string, mixed> $values */
	private function update(string $table, string $userId, string $keyColumn, int|string $key, array $values): void {
		$query = $this->db->getQueryBuilder();
		$query->update($table);
		/** @var mixed $value */
		foreach ($values as $column => $value) {
			$query->set($column, self::parameter($query, $value));
		}
		$query->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq($keyColumn, $query->createNamedParameter($key, is_int($key) ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_STR)));
		$query->executeStatement();
	}

	/** @param list<int> $keys */
	private function deleteWhere(string $table, string $userId, string $keyColumn, array $keys): void {
		foreach (array_chunk($keys, self::CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->delete($table)
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->in($keyColumn, $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$query->executeStatement();
		}
	}

	/** The value as a parameter of its own type. */
	private static function parameter(IQueryBuilder $query, mixed $value): IParameter {
		if ($value === null) {
			return $query->createNamedParameter(null, IQueryBuilder::PARAM_NULL);
		}
		if (is_bool($value)) {
			return $query->createNamedParameter($value, IQueryBuilder::PARAM_BOOL);
		}
		return is_int($value) ? $query->createNamedParameter($value, IQueryBuilder::PARAM_INT) : $query->createNamedParameter($value);
	}
}
