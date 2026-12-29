<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\Store\StorageTimes;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Reads the storage times by file id, 1,000 ids to a query. */
final class FileCacheStorageTimes implements StorageTimes {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function of(array $fileIds): array {
		$times = [];
		foreach (array_chunk($fileIds, IQueryBuilder::MAX_IN_PARAMETERS) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('fileid', 'mtime', 'storage_mtime')
				->from('filecache')
				->where($query->expr()->in('fileid', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				// Core's own cache entry falls back to the mtime for a row without a storage time.
				$times[(int)$row['fileid']] = (int)$row['storage_mtime'] ?: (int)$row['mtime'];
			}
			$result->closeCursor();
		}
		return $times;
	}
}
