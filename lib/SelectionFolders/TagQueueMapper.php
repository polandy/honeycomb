<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Db\InsertStatements;
use OCA\Honeycomb\Db\UserRowQueries;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The photos of the tag runs in `honeycomb_selfolders_queue`, one run per user (ADR 0134). */
final readonly class TagQueueMapper implements TagQueue {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_selfolders_queue';
	private const string WAITING = 'waiting';
	private const string DONE = 'done';
	private const string FAILED = 'failed';
	/** A photo a stop kept back while the failed ones are tried again. */
	private const string LEFT = 'left';
	private const array COLUMNS = [
		'user_id' => IQueryBuilder::PARAM_STR,
		'run_id' => IQueryBuilder::PARAM_STR,
		'removing' => IQueryBuilder::PARAM_BOOL,
		'folder_id' => IQueryBuilder::PARAM_INT,
		'file_id' => IQueryBuilder::PARAM_INT,
		'tags' => IQueryBuilder::PARAM_STR,
		'state' => IQueryBuilder::PARAM_STR,
	];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}

	#[\Override]
	public function fill(string $userId, string $runId, bool $removing, array $photos): void {
		$rows = array_map(static fn (QueuedPhoto $photo): array => [
			'user_id' => $userId,
			'run_id' => $runId,
			'removing' => $removing,
			'folder_id' => $photo->folderId,
			'file_id' => $photo->fileId,
			'tags' => json_encode($photo->tags, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
			'state' => self::WAITING,
		], $photos);
		$this->db->beginTransaction();
		try {
			$this->forgetUser($userId);
			$this->insertRows(new InsertStatements(self::TABLE, self::COLUMNS), $rows);
			$this->db->commit();
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	#[\Override]
	public function next(string $userId, string $runId, int $limit): array {
		return $this->photos($userId, $runId, [self::WAITING], $limit);
	}

	#[\Override]
	public function unended(string $userId, string $runId, int $limit): array {
		return $this->photos($userId, $runId, [self::WAITING, self::LEFT], $limit);
	}

	#[\Override]
	public function settle(string $userId, int $id, ?TagFailure $failure = null, string $path = ''): void {
		$query = $this->db->getQueryBuilder();
		$query->update(self::TABLE)
			->set('state', $query->createNamedParameter($failure === null ? self::DONE : self::FAILED))
			->set('reason', $query->createNamedParameter($failure?->value))
			->set('path', $query->createNamedParameter($failure === null ? null : $path))
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('id', $query->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	#[\Override]
	public function tally(string $userId, string $runId): ?array {
		$query = $this->run($userId, $runId, 'state', 'removing');
		$query->selectAlias($query->func()->count('*'), 'photos')->groupBy('state', 'removing');
		$result = $query->executeQuery();
		$counts = [self::DONE => 0, self::FAILED => 0, self::LEFT => 0, self::WAITING => 0];
		$removing = false;
		foreach ($result->fetchAll() as $row) {
			$counts[(string)$row['state']] = (int)$row['photos'];
			$removing = (bool)$row['removing'];
		}
		$result->closeCursor();
		$total = array_sum($counts);
		return $total === 0 ? null : ['removing' => $removing, 'total' => $total, 'done' => $counts[self::DONE], 'failed' => $counts[self::FAILED], 'left' => $counts[self::LEFT]];
	}

	#[\Override]
	public function failed(string $userId, string $runId): array {
		$query = $this->run($userId, $runId, 'file_id', 'path', 'reason');
		$query->andWhere($query->expr()->eq('state', $query->createNamedParameter(self::FAILED)))->orderBy('id', 'ASC');
		$result = $query->executeQuery();
		$failed = array_map(static fn (array $row): array => ['fileId' => (int)$row['file_id'], 'path' => (string)$row['path'], 'reason' => (string)$row['reason']], $result->fetchAll());
		$result->closeCursor();
		return $failed;
	}

	#[\Override]
	public function retry(string $userId, string $runId): bool {
		$this->db->beginTransaction();
		try {
			$this->restate($userId, $runId, self::WAITING, self::LEFT);
			$tried = $this->restate($userId, $runId, self::FAILED, self::WAITING, TagFailure::Missing);
			if ($tried === 0) {
				$this->db->rollBack();
				return false;
			}
			$this->db->commit();
			return true;
		} catch (\Throwable $failure) {
			$this->db->rollBack();
			throw $failure;
		}
	}

	/** Gives the run's photos of one state another, but those of the reason `$but`; answers how many. */
	private function restate(string $userId, string $runId, string $from, string $to, ?TagFailure $but = null): int {
		$query = $this->db->getQueryBuilder();
		$query->update(self::TABLE)->set('state', $query->createNamedParameter($to))
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('run_id', $query->createNamedParameter($runId)))
			->andWhere($query->expr()->eq('state', $query->createNamedParameter($from)));
		if ($but !== null) {
			$query->andWhere($query->expr()->neq('reason', $query->createNamedParameter($but->value)));
		}
		return $query->executeStatement();
	}

	/**
	 * @param list<string> $states
	 * @return list<QueuedPhoto>
	 */
	private function photos(string $userId, string $runId, array $states, int $limit): array {
		$query = $this->run($userId, $runId, 'id', 'folder_id', 'file_id', 'tags');
		$query->andWhere($query->expr()->in('state', $query->createNamedParameter($states, IQueryBuilder::PARAM_STR_ARRAY)))
			->orderBy('id', 'ASC')->setMaxResults($limit);
		$result = $query->executeQuery();
		$photos = [];
		foreach ($result->fetchAll() as $row) {
			/** @var list<string> $tags */
			$tags = json_decode((string)$row['tags'], true, 8, JSON_THROW_ON_ERROR);
			$photos[] = new QueuedPhoto((int)$row['folder_id'], (int)$row['file_id'], $tags, (int)$row['id']);
		}
		$result->closeCursor();
		return $photos;
	}

	private function run(string $userId, string $runId, string ...$columns): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$query->select(...$columns)->from(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('run_id', $query->createNamedParameter($runId)));
		return $query;
	}
}
