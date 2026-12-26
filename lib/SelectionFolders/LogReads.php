<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The reads of the run log `honeycomb_selfolders_log` (ADR 0107, ADR 0130). */
trait LogReads {
	private readonly IDBConnection $db;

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
}
