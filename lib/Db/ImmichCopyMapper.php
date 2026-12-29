<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;
use OCP\DB\Exception as DbException;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The verified copies of Immich assets in `honeycomb_immich_copies` (IMMICH-009.1, ADR 0103). */
final class ImmichCopyMapper implements CopyRecordStore {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_immich_copies';
	/** The most values one `IN` list names. */
	private const int CHUNK = 1_000;
	private const array COLUMNS = ['asset_id', 'picture_id', 'members', 'file_id', 'size', 'checksum', 'etag', 'motion', 'removed_at'];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	/** Updates each row, else inserts it; the unique index settles a concurrent insert. */
	#[\Override]
	public function put(string $userId, string $connectionId, array $records, int $at): void {
		foreach ($records as $record) {
			if ($this->update($userId, $connectionId, $record, $at) > 0) {
				continue;
			}
			if (!$this->insert($userId, $connectionId, $record, $at)) {
				$this->update($userId, $connectionId, $record, $at);
			}
		}
	}

	/**
	 * Inserts the row; false when a concurrent request inserted it first.
	 * @throws \OCP\DB\Exception
	 */
	private function insert(string $userId, string $connectionId, CopyRecord $record, int $at): bool {
		$query = $this->db->getQueryBuilder();
		$query->insert(self::TABLE)->values([
			'user_id' => $query->createNamedParameter($userId),
			'connection_id' => $query->createNamedParameter($connectionId),
			'asset_id' => $query->createNamedParameter($record->assetId),
			'picture_id' => $query->createNamedParameter($record->pictureId),
			'members' => $query->createNamedParameter($record->members, IQueryBuilder::PARAM_INT),
			'file_id' => $query->createNamedParameter($record->fileId, IQueryBuilder::PARAM_INT),
			'size' => $query->createNamedParameter($record->size, IQueryBuilder::PARAM_INT),
			'checksum' => $query->createNamedParameter($record->checksum),
			'etag' => $query->createNamedParameter($record->etag),
			'motion' => $query->createNamedParameter($record->motion, IQueryBuilder::PARAM_BOOL),
			'recorded_at' => $query->createNamedParameter($at, IQueryBuilder::PARAM_INT),
		]);
		try {
			$query->executeStatement();
		} catch (DbException $e) {
			if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}
			return false;
		}
		return true;
	}

	#[\Override]
	public function find(string $userId, string $connectionId, array $assetIds): array {
		$found = [];
		foreach ($this->rows($userId, $connectionId, 'asset_id', $assetIds) as $record) {
			$found[$record->assetId] = $record;
		}
		return $found;
	}

	#[\Override]
	public function ofPictures(string $userId, string $connectionId, array $pictureIds): array {
		return $this->rows($userId, $connectionId, 'picture_id', $pictureIds);
	}

	#[\Override]
	public function markRemoved(string $userId, string $connectionId, array $assetIds, int $at): void {
		$this->setRemovedAt($userId, $connectionId, $assetIds, $at);
	}

	#[\Override]
	public function markRestored(string $userId, string $connectionId, array $assetIds): void {
		$this->setRemovedAt($userId, $connectionId, $assetIds, null);
	}

	/** @param list<string> $assetIds */
	private function setRemovedAt(string $userId, string $connectionId, array $assetIds, ?int $at): void {
		foreach (array_chunk($assetIds, self::CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->update(self::TABLE)
				->set('removed_at', $query->createNamedParameter($at, $at === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT))
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
				->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
				->executeStatement();
		}
	}

	#[\Override]
	public function forget(string $userId, string $connectionId, array $assetIds): void {
		foreach (array_chunk($assetIds, self::CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->delete(self::TABLE)
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
				->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
				->executeStatement();
		}
	}

	#[\Override]
	public function keepOnly(array $kept): int {
		$query = $this->db->getQueryBuilder();
		$query->selectDistinct(['user_id', 'connection_id'])->from(self::TABLE);
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		$removed = 0;
		foreach ($rows as $row) {
			if (!in_array([(string)$row['connection_id'], (string)$row['user_id']], $kept, true)) {
				$delete = $this->db->getQueryBuilder();
				$removed += $delete->delete(self::TABLE)
					->where($delete->expr()->eq('user_id', $delete->createNamedParameter((string)$row['user_id'])))
					->andWhere($delete->expr()->eq('connection_id', $delete->createNamedParameter((string)$row['connection_id'])))
					->executeStatement();
			}
		}
		return $removed;
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}

	/**
	 * The records whose column holds one of the values, in asset id order.
	 * @param list<string> $values
	 * @return list<CopyRecord>
	 */
	private function rows(string $userId, string $connectionId, string $column, array $values): array {
		$records = [];
		foreach (array_chunk(array_values(array_unique($values)), self::CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select(...self::COLUMNS)->from(self::TABLE)
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
				->andWhere($query->expr()->in($column, $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
				->orderBy('asset_id');
			$result = $query->executeQuery();
			foreach ($result->fetchAll() as $row) {
				$records[] = new CopyRecord((string)$row['asset_id'], (string)$row['picture_id'], (int)$row['members'], (int)$row['file_id'], (int)$row['size'],
					(string)$row['checksum'], (string)$row['etag'], (bool)$row['motion'], $row['removed_at'] === null ? null : (int)$row['removed_at']);
			}
			$result->closeCursor();
		}
		usort($records, static fn (CopyRecord $a, CopyRecord $b): int => $a->assetId <=> $b->assetId);
		return $records;
	}

	private function update(string $userId, string $connectionId, CopyRecord $record, int $at): int {
		$query = $this->db->getQueryBuilder();
		return $query->update(self::TABLE)
			->set('picture_id', $query->createNamedParameter($record->pictureId))
			->set('members', $query->createNamedParameter($record->members, IQueryBuilder::PARAM_INT))
			->set('file_id', $query->createNamedParameter($record->fileId, IQueryBuilder::PARAM_INT))
			->set('size', $query->createNamedParameter($record->size, IQueryBuilder::PARAM_INT))
			->set('checksum', $query->createNamedParameter($record->checksum))
			->set('etag', $query->createNamedParameter($record->etag))
			->set('motion', $query->createNamedParameter($record->motion, IQueryBuilder::PARAM_BOOL))
			->set('recorded_at', $query->createNamedParameter($at, IQueryBuilder::PARAM_INT))
			->set('removed_at', $query->createNamedParameter(null, IQueryBuilder::PARAM_NULL))
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->eq('asset_id', $query->createNamedParameter($record->assetId)))
			->executeStatement();
	}
}
