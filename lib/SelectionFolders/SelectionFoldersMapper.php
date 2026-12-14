<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\DB\QueryBuilder\IParameter;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The module's tables `honeycomb_selfolders_*` (ADR 0104); the run log of ADR 0107 comes with step 1. */
final class SelectionFoldersMapper implements ScanStore {
	use FileRowColumns;

	private const string FOLDERS = 'honeycomb_selfolders_folders';
	private const string FILES = 'honeycomb_selfolders_files';
	private const string PAIRS = 'honeycomb_selfolders_pairs';
	private const string LOG = 'honeycomb_selfolders_log';
	private const string LIST_SEPARATOR = ',';
	/** Ids per `IN` list, below every database's limit. */
	private const int CHUNK = 500;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		foreach ([self::FOLDERS, self::FILES, self::PAIRS, self::LOG] as $table) {
			$query = $this->db->getQueryBuilder();
			$query->delete($table)->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))->executeStatement();
		}
	}

	#[\Override]
	public function folders(string $userId): array {
		$folders = [];
		foreach ($this->userRows(self::FOLDERS, $userId) as $row) {
			$folders[] = new FolderRow((int)$row['folder_id'], (string)$row['path'], (bool)($row['included'] ?? true), self::text($row['trip']), (string)$row['scan_id'], (string)$row['scan_pass'], (int)$row['started_at'], self::integer($row['scanned_at']), (bool)$row['stopped']);
		}
		usort($folders, static fn (FolderRow $a, FolderRow $b): int => strcmp($a->path, $b->path));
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
				$values = ['path' => $path, 'scan_id' => $scanId, 'scan_pass' => ScanService::LIBRARY, 'started_at' => $now, 'scanned_at' => null, 'stopped' => false];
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
	public function setPass(string $userId, string $scanId, string $pass, ?int $scannedAt): void {
		$this->update(self::FOLDERS, $userId, 'scan_id', $scanId, ['scan_pass' => $pass, 'scanned_at' => $scannedAt]);
	}

	#[\Override]
	public function stop(string $userId, string $scanId): void {
		$this->update(self::FOLDERS, $userId, 'scan_id', $scanId, ['stopped' => true]);
	}

	#[\Override]
	public function updateFolder(string $userId, int $folderId, ?bool $included, ?string $trip): bool {
		$values = array_filter(['included' => $included, 'trip' => $trip], static fn (mixed $value): bool => $value !== null);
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
	public function replaceFiles(string $userId, array $rows): void {
		$old = [];
		foreach ($this->files($userId) as $row) {
			$old[$row->fileId] = $row;
		}
		$this->db->beginTransaction();
		try {
			$listed = [];
			foreach ($rows as $row) {
				$listed[$row->fileId] = true;
				$before = $old[$row->fileId] ?? null;
				if ($before === null) {
					$this->insert(self::FILES, ['user_id' => $userId, ...self::fileValues($row)]);
				} elseif (self::fileValues($before->relisted($row)) !== self::fileValues($before)) {
					$this->update(self::FILES, $userId, 'file_id', $row->fileId, self::fileValues($before->relisted($row)));
				}
			}
			$this->deleteWhere(self::FILES, $userId, 'file_id', array_values(array_diff(array_keys($old), array_keys($listed))));
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	#[\Override]
	public function saveFiles(string $userId, array $rows): void {
		foreach ($rows as $row) {
			$this->update(self::FILES, $userId, 'file_id', $row->fileId, self::fileValues($row));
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
