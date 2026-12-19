<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;
use OCA\Honeycomb\Domain\Store\CleanupLogStore;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The duplicates cleanup log of each user, in `honeycomb_cleanup_log` (ADR 0122). */
final class CleanupLogMapper implements CleanupLogStore {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_cleanup_log';
	private const int IN_CHUNK = 1_000;
	private const array COLUMNS = [
		'user_id' => IQueryBuilder::PARAM_STR,
		'run_id' => IQueryBuilder::PARAM_STR,
		'lead_id' => IQueryBuilder::PARAM_INT,
		'file_id' => IQueryBuilder::PARAM_INT,
		'folder_id' => IQueryBuilder::PARAM_INT,
		'folder' => IQueryBuilder::PARAM_STR,
		'bytes' => IQueryBuilder::PARAM_INT,
		'recorded_at' => IQueryBuilder::PARAM_INT,
		'state' => IQueryBuilder::PARAM_INT,
	];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function record(string $userId, array $entries): void {
		$this->insertRows(new InsertStatements(self::TABLE, self::COLUMNS), array_map(static fn (CleanupEntry $entry): array => [
			'user_id' => $userId,
			'run_id' => $entry->runId,
			'lead_id' => $entry->leadId,
			'file_id' => $entry->fileId,
			'folder_id' => $entry->folderId,
			'folder' => $entry->folder,
			'bytes' => $entry->bytes,
			'recorded_at' => $entry->recordedAt,
			'state' => $entry->state->value,
		], $entries));
	}

	#[\Override]
	public function run(string $userId, string $runId): array {
		$query = $this->select($userId);
		$query->andWhere($query->expr()->eq('run_id', $query->createNamedParameter($runId)))->orderBy('id');
		return $this->entries($query);
	}

	#[\Override]
	public function since(string $userId, int $since): array {
		$query = $this->select($userId);
		$query->andWhere($query->expr()->gte('recorded_at', $query->createNamedParameter($since, IQueryBuilder::PARAM_INT)))
			->orderBy('recorded_at', 'DESC')->addOrderBy('id');
		return $this->entries($query);
	}

	#[\Override]
	public function mark(string $userId, array $ids, CleanupState $state): void {
		foreach (array_chunk($ids, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->update(self::TABLE)
				->set('state', $query->createNamedParameter($state->value, IQueryBuilder::PARAM_INT))
				->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($query->expr()->in('id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->executeStatement();
		}
	}

	#[\Override]
	public function forgetBefore(string $userId, int $before): void {
		$query = $this->db->getQueryBuilder();
		$query->delete(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->lt('recorded_at', $query->createNamedParameter($before, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}

	private function select(string $userId): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$query->select('id', 'run_id', 'lead_id', 'file_id', 'folder_id', 'folder', 'bytes', 'recorded_at', 'state')->from(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)));
		return $query;
	}

	/**
	 * @return list<CleanupEntry>
	 * @throws \OCP\DB\Exception
	 */
	private function entries(IQueryBuilder $query): array {
		$result = $query->executeQuery();
		$entries = [];
		while (($row = $result->fetch()) !== false) {
			/** @var array{id: int|string, run_id: string, lead_id: int|string, file_id: int|string, folder_id: int|string, folder: string, bytes: int|string, recorded_at: int|string, state: int|string} $row */
			$entries[] = new CleanupEntry($row['run_id'], (int)$row['lead_id'], (int)$row['file_id'], (int)$row['folder_id'], $row['folder'], (int)$row['bytes'], (int)$row['recorded_at'], CleanupState::tryFrom((int)$row['state']) ?? CleanupState::Trashed, (int)$row['id']);
		}
		$result->closeCursor();
		return $entries;
	}
}
