<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Db\InsertStatements;
use OCA\Honeycomb\Db\UserRowQueries;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The table `honeycomb_selfolders_ahead` (ADR 0131). */
final readonly class ReadAheadMapper implements ReadAheadStore {
	use FileRowColumns;
	use UserRowQueries;

	private const string TABLE = 'honeycomb_selfolders_ahead';
	/** Ids per `IN` list, below every database's limit. */
	private const int CHUNK = 500;
	private const array COLUMNS = [
		'user_id' => IQueryBuilder::PARAM_STR,
		'file_id' => IQueryBuilder::PARAM_INT,
		'etag' => IQueryBuilder::PARAM_STR,
		'unreadable' => IQueryBuilder::PARAM_BOOL,
		'document_ids' => IQueryBuilder::PARAM_STR,
		'derived_ids' => IQueryBuilder::PARAM_STR,
		'exif_key' => IQueryBuilder::PARAM_STR,
		'exif_subsec' => IQueryBuilder::PARAM_STR,
		'content_hash' => IQueryBuilder::PARAM_STR,
		'pixel_hash' => IQueryBuilder::PARAM_STR,
		'pixel_etag' => IQueryBuilder::PARAM_STR,
	];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function fileIds(string $userId, int $after, int $limit): array {
		$query = $this->select($userId, 'file_id');
		$query->andWhere($query->expr()->gt('file_id', $query->createNamedParameter($after, IQueryBuilder::PARAM_INT)))->orderBy('file_id')->setMaxResults($limit);
		$result = $query->executeQuery();
		$fileIds = [];
		while (is_array($row = $result->fetch())) {
			$fileIds[] = (int)$row['file_id'];
		}
		$result->closeCursor();
		return $fileIds;
	}

	#[\Override]
	public function find(string $userId, array $fileIds): array {
		$rows = [];
		foreach (array_chunk($fileIds, self::CHUNK) as $chunk) {
			$query = $this->select($userId);
			$rows += self::fetch($query->andWhere($query->expr()->in('file_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY))));
		}
		return $rows;
	}

	#[\Override]
	public function save(string $userId, array $rows): void {
		if ($rows === []) {
			return;
		}
		$values = array_map(static fn (FileRow $row): array => array_intersect_key(['user_id' => $userId] + self::fileValues($row), self::COLUMNS), $rows);
		$this->db->beginTransaction();
		try {
			$this->drop($userId, array_map(static fn (FileRow $row): int => $row->fileId, $rows));
			$this->insertRows(new InsertStatements(self::TABLE, self::COLUMNS), $values);
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	#[\Override]
	public function drop(string $userId, array $fileIds): void {
		$this->deleteUserFileRows(self::TABLE, $userId, $fileIds);
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}

	private function select(string $userId, string $columns = '*'): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$query->select($columns)->from(self::TABLE)->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)));
		return $query;
	}

	/** @return array<int, FileRow> */
	private static function fetch(IQueryBuilder $query): array {
		$result = $query->executeQuery();
		$rows = [];
		while (is_array($row = $result->fetch())) {
			$rows[(int)$row['file_id']] = self::fileRow(['kind' => FileRow::LIBRARY, 'picture_id' => $row['file_id'], 'folder_id' => null, 'path' => '', 'size' => 0, 'role' => FileRow::RENDERED, 'read_etag' => $row['etag']] + $row);
		}
		$result->closeCursor();
		return $rows;
	}
}
