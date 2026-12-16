<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\HashKind;
use OCA\Honeycomb\Domain\Store\HashFailureStore;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Keeps the failed etag of each file and kind of hash in `honeycomb_hash_failures`, without a user (ADR 0111). */
final class HashFailureMapper implements HashFailureStore {
	use FileRowQueries;

	private const string TABLE = 'honeycomb_hash_failures';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	/** The table, without the instance's prefix. */
	#[\Override]
	public function getTableName(): string {
		return self::TABLE;
	}

	#[\Override]
	public function find(HashKind $kind, array $fileIds): array {
		$etags = [];
		foreach ($this->findFileRows(null, $fileIds) as $row) {
			if ($row['kind'] === $kind->value) {
				$etags[(int)$row['file_id']] = (string)$row['etag'];
			}
		}
		return $etags;
	}

	/** Updates first and inserts only a new row, so a racing record of the same failure is no error. */
	#[\Override]
	public function record(HashKind $kind, int $fileId, string $etag): void {
		$query = $this->db->getQueryBuilder();
		$updated = $query->update(self::TABLE)
			->set('etag', $query->createNamedParameter($etag))
			->where($query->expr()->eq('file_id', $query->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->andWhere($query->expr()->eq('kind', $query->createNamedParameter($kind->value)))
			->executeStatement();
		if ($updated === 0) {
			$this->db->insertIgnoreConflict(self::TABLE, ['file_id' => $fileId, 'kind' => $kind->value, 'etag' => $etag]);
		}
	}

	#[\Override]
	public function clearAll(): int {
		return $this->clearRows(null);
	}
}
