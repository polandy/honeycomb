<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCP\AppFramework\Db\TTransactional;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Keeps the one content hash of each file in `honeycomb_content_hashes`, without a user (ADR 0097). */
final class ContentHashMapper implements ContentHashStore {
	use FileRowQueries;
	use TTransactional;

	private const string TABLE = 'honeycomb_content_hashes';
	private const array COLUMNS = [
		'file_id' => IQueryBuilder::PARAM_INT,
		'etag' => IQueryBuilder::PARAM_STR,
		'size' => IQueryBuilder::PARAM_INT,
		'sha256' => IQueryBuilder::PARAM_STR,
	];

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
	public function find(array $fileIds): array {
		$hashes = [];
		foreach ($this->findFileRows(null, $fileIds) as $row) {
			$hash = new ContentHash((int)$row['file_id'], (string)$row['etag'], (int)$row['size'], (string)$row['sha256']);
			$hashes[$hash->fileId] = $hash;
		}
		return $hashes;
	}

	/** Sorted by file id, so two saves at once take their row locks in the same order. */
	#[\Override]
	public function replace(array $hashes): void {
		usort($hashes, static fn (ContentHash $a, ContentHash $b): int => $a->fileId <=> $b->fileId);
		$this->atomic(function () use ($hashes): void {
			$this->upsertFileRows(
				null,
				self::COLUMNS,
				array_map(static fn (ContentHash $hash): array => ['file_id' => $hash->fileId, 'etag' => $hash->etag, 'size' => $hash->size, 'sha256' => $hash->sha256], $hashes),
			);
		}, $this->db);
	}

	#[\Override]
	public function clearAll(): int {
		return $this->clearRows(null);
	}
}
