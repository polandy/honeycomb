<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Immich\AlbumDone;
use OCA\Honeycomb\Immich\AlbumDoneStore;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The user's album Done statuses in `honeycomb_album_done` (IMMICH-005.12). */
final class AlbumDoneMapper implements AlbumDoneStore {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_album_done';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function find(string $userId, string $connectionId, array $albumIds): array {
		if ($albumIds === []) {
			return [];
		}
		$query = $this->db->getQueryBuilder();
		$query->select('album_id', 'done_at', 'assets')->from(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('album_id', $query->createNamedParameter($albumIds, IQueryBuilder::PARAM_STR_ARRAY)));
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		$found = [];
		foreach ($rows as $row) {
			$found[(string)$row['album_id']] = new AlbumDone((int)$row['done_at'], (int)$row['assets']);
		}
		return $found;
	}

	/** Updates the row, else inserts it; the unique index settles a concurrent insert. */
	#[\Override]
	public function put(string $userId, string $connectionId, string $albumId, AlbumDone $done): void {
		if ($this->update($userId, $connectionId, $albumId, $done) > 0) {
			return;
		}
		$inserted = $this->db->insertIgnoreConflict(self::TABLE, [
			'user_id' => $userId,
			'connection_id' => $connectionId,
			'album_id' => $albumId,
			'done_at' => $done->at,
			'assets' => $done->assets,
		]);
		if ($inserted === 0) {
			$this->update($userId, $connectionId, $albumId, $done);
		}
	}

	#[\Override]
	public function remove(string $userId, string $connectionId, string $albumId): void {
		$query = $this->db->getQueryBuilder();
		$query->delete(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->eq('album_id', $query->createNamedParameter($albumId)))
			->executeStatement();
	}

	#[\Override]
	public function doneAlbumIds(string $userId, string $connectionId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('album_id')->from(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->orderBy('album_id');
		$result = $query->executeQuery();
		$ids = array_map(static fn (mixed $id): string => (string)$id, $result->fetchAll(\PDO::FETCH_COLUMN));
		$result->closeCursor();
		return $ids;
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

	private function update(string $userId, string $connectionId, string $albumId, AlbumDone $done): int {
		$query = $this->db->getQueryBuilder();
		return $query->update(self::TABLE)
			->set('done_at', $query->createNamedParameter($done->at, IQueryBuilder::PARAM_INT))
			->set('assets', $query->createNamedParameter($done->assets, IQueryBuilder::PARAM_INT))
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->eq('album_id', $query->createNamedParameter($albumId)))
			->executeStatement();
	}
}
