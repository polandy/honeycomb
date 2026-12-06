<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Immich\ImmichRetiredStore;
use OCA\Honeycomb\Immich\RetiredConnection;
use OCP\IDBConnection;

/** When the sweep first found each connection gone, in `honeycomb_immich_retired` (ADR 0085). */
final class ImmichRetiredMapper implements ImmichRetiredStore {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_immich_retired';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	/** The unique index keeps the first time, also against a concurrent sweep. */
	#[\Override]
	public function retire(string $userId, string $connectionId, int $at): void {
		$this->db->insertIgnoreConflict(self::TABLE, [
			'connection_id' => $connectionId,
			'user_id' => $userId,
			'retired_at' => $at,
		]);
	}

	#[\Override]
	public function all(): array {
		$query = $this->db->getQueryBuilder();
		$query->select('connection_id', 'user_id', 'retired_at')->from(self::TABLE)->orderBy('user_id')->addOrderBy('connection_id');
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		return array_map(static fn (array $row): RetiredConnection => new RetiredConnection((string)$row['connection_id'], (string)$row['user_id'], (int)$row['retired_at']), $rows);
	}

	#[\Override]
	public function remove(string $userId, string $connectionId): void {
		$query = $this->db->getQueryBuilder();
		$query->delete(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->executeStatement();
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}
}
