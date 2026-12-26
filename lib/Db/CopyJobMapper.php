<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyFileKind;
use OCA\Honeycomb\Domain\Copy\CopyFileOutcome;
use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyMode;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;
use OCA\Honeycomb\Domain\Copy\CopySource;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCP\AppFramework\Db\TTransactional;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Copy jobs in `honeycomb_copy_jobs` and their photos in `honeycomb_copy_items` (MOVE-006, ADR 0112). */
final class CopyJobMapper implements CopyJobStore {
	use TTransactional;
	use UserRowQueries;

	private const string JOBS = 'honeycomb_copy_jobs';
	private const string ITEMS = 'honeycomb_copy_items';
	private const array JOB_COLUMNS = ['id', 'user_id', 'target', 'target_id', 'mode', 'conflict', 'write_decisions', 'permanent', 'state', 'reason', 'total', 'lease_until', 'created_at', 'updated_at'];
	private const array ITEM_COLUMNS = ['id', 'job_id', 'position', 'files', 'xmp', 'result', 'outcomes', 'created'];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function create(CopyJob $job, array $items): int {
		return $this->atomic(function () use ($job, $items): int {
			$query = $this->db->getQueryBuilder();
			$query->insert(self::JOBS)->values([
				'user_id' => $query->createNamedParameter($job->userId),
				'target' => $query->createNamedParameter($job->target),
				'target_id' => $query->createNamedParameter($job->targetId, IQueryBuilder::PARAM_INT),
				'mode' => $query->createNamedParameter($job->mode->value),
				'conflict' => $query->createNamedParameter($job->conflict->value),
				'write_decisions' => $query->createNamedParameter($job->writeDecisions, IQueryBuilder::PARAM_BOOL),
				'permanent' => $query->createNamedParameter($job->permanent, IQueryBuilder::PARAM_BOOL),
				'state' => $query->createNamedParameter($job->state->value),
				'reason' => $query->createNamedParameter($job->reason),
				'total' => $query->createNamedParameter($job->total, IQueryBuilder::PARAM_INT),
				'created_at' => $query->createNamedParameter($job->createdAt, IQueryBuilder::PARAM_INT),
				'updated_at' => $query->createNamedParameter($job->updatedAt, IQueryBuilder::PARAM_INT),
			])->executeStatement();
			$id = $query->getLastInsertId();
			foreach ($items as $item) {
				$this->insertItem($id, $job->userId, $item);
			}
			return $id;
		}, $this->db);
	}

	private function insertItem(int $jobId, string $userId, CopyItem $item): void {
		$query = $this->db->getQueryBuilder();
		$query->insert(self::ITEMS)->values([
			'job_id' => $query->createNamedParameter($jobId, IQueryBuilder::PARAM_INT),
			'user_id' => $query->createNamedParameter($userId),
			'position' => $query->createNamedParameter($item->position, IQueryBuilder::PARAM_INT),
			'files' => $query->createNamedParameter(json_encode(array_map(static fn (CopySource $file): array => $file->toArray(), $item->files), JSON_THROW_ON_ERROR)),
			'xmp' => $query->createNamedParameter($item->xmp, $item->xmp === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_LOB),
			'result' => $query->createNamedParameter($item->result->value),
		])->executeStatement();
	}

	#[\Override]
	public function job(int $id): ?CopyJob {
		$query = $this->db->getQueryBuilder();
		$query->select(...self::JOB_COLUMNS)->from(self::JOBS)
			->where($query->expr()->eq('id', $query->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
		$result = $query->executeQuery();
		$row = $result->fetch();
		$result->closeCursor();
		return is_array($row) ? self::jobOf($row) : null;
	}

	#[\Override]
	public function jobs(string $userId, int $limit): array {
		$query = $this->db->getQueryBuilder();
		$query->select(...self::JOB_COLUMNS)->from(self::JOBS)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->orderBy('id', 'DESC')
			->setMaxResults($limit);
		$result = $query->executeQuery();
		$jobs = array_map(self::jobOf(...), $result->fetchAll());
		$result->closeCursor();
		return $jobs;
	}

	#[\Override]
	public function setState(int $id, CopyJobState $state, ?string $reason, int $now, array $from = []): bool {
		$query = $this->db->getQueryBuilder();
		$query->update(self::JOBS)
			->set('state', $query->createNamedParameter($state->value))
			->set('reason', $query->createNamedParameter($reason))
			->set('updated_at', $query->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($query->expr()->eq('id', $query->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
		if ($from !== []) {
			$query->andWhere($query->expr()->in('state', $query->createNamedParameter(array_map(static fn (CopyJobState $each): string => $each->value, $from), IQueryBuilder::PARAM_STR_ARRAY)));
		}
		return $query->executeStatement() > 0;
	}

	#[\Override]
	public function takeLease(int $id, int $now, int $until): bool {
		$query = $this->db->getQueryBuilder();
		$query->update(self::JOBS)
			->set('lease_until', $query->createNamedParameter($until, IQueryBuilder::PARAM_INT))
			->where($query->expr()->eq('id', $query->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($query->expr()->orX(
				$query->expr()->isNull('lease_until'),
				$query->expr()->lte('lease_until', $query->createNamedParameter($now, IQueryBuilder::PARAM_INT)),
			));
		return $query->executeStatement() > 0;
	}

	#[\Override]
	public function renewLease(int $id, int $until): void {
		$this->setLease($id, $until);
	}

	#[\Override]
	public function releaseLease(int $id): void {
		$this->setLease($id, null);
	}

	private function setLease(int $id, ?int $until): void {
		$query = $this->db->getQueryBuilder();
		$query->update(self::JOBS)
			->set('lease_until', $query->createNamedParameter($until, $until === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT))
			->where($query->expr()->eq('id', $query->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	#[\Override]
	public function items(int $jobId, array $results = [], ?int $limit = null): array {
		$query = $this->db->getQueryBuilder();
		$query->select(...self::ITEM_COLUMNS)->from(self::ITEMS)
			->where($query->expr()->eq('job_id', $query->createNamedParameter($jobId, IQueryBuilder::PARAM_INT)))
			->orderBy('position');
		if ($results !== []) {
			$query->andWhere($query->expr()->in('result', $query->createNamedParameter(array_map(static fn (CopyPhotoResult $result): string => $result->value, $results), IQueryBuilder::PARAM_STR_ARRAY)));
		}
		if ($limit !== null) {
			$query->setMaxResults($limit);
		}
		$result = $query->executeQuery();
		$items = array_map(self::itemOf(...), $result->fetchAll());
		$result->closeCursor();
		return $items;
	}

	#[\Override]
	public function sourceIds(int $jobId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('files')->from(self::ITEMS)
			->where($query->expr()->eq('job_id', $query->createNamedParameter($jobId, IQueryBuilder::PARAM_INT)));
		$result = $query->executeQuery();
		$ids = [];
		foreach ($result->fetchAll() as $row) {
			array_push($ids, ...array_map(static fn (mixed $file): int => CopySource::fromArray($file)->fileId, self::decoded($row['files'])));
		}
		$result->closeCursor();
		$ids = array_values(array_unique($ids));
		sort($ids);
		return $ids;
	}

	#[\Override]
	public function hasCreated(int $jobId, int $fileId): bool {
		$query = $this->db->getQueryBuilder();
		$query->select('created')->from(self::ITEMS)
			->where($query->expr()->eq('job_id', $query->createNamedParameter($jobId, IQueryBuilder::PARAM_INT)))
			->andWhere($query->expr()->like('created', $query->createNamedParameter('%' . $fileId . '%')));
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		// The pattern also finds the digits within a longer id.
		return array_filter($rows, static fn (array $row): bool => in_array($fileId, self::decoded($row['created']), true)) !== [];
	}

	#[\Override]
	public function saveItem(CopyItem $item): void {
		$query = $this->db->getQueryBuilder();
		$query->update(self::ITEMS)
			->set('result', $query->createNamedParameter($item->result->value))
			->set('outcomes', $query->createNamedParameter(json_encode(array_map(static fn (CopyFileOutcome $outcome): array => $outcome->toArray(), $item->outcomes), JSON_THROW_ON_ERROR), IQueryBuilder::PARAM_LOB))
			->set('created', $query->createNamedParameter(json_encode($item->created, JSON_THROW_ON_ERROR)))
			->where($query->expr()->eq('id', $query->createNamedParameter($item->id, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	#[\Override]
	public function counts(int $jobId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('result')->selectAlias($query->func()->count('*'), 'photos')->from(self::ITEMS)
			->where($query->expr()->eq('job_id', $query->createNamedParameter($jobId, IQueryBuilder::PARAM_INT)))
			->groupBy('result');
		$result = $query->executeQuery();
		$counts = [];
		foreach ($result->fetchAll() as $row) {
			$counts[(string)$row['result']] = (int)$row['photos'];
		}
		$result->closeCursor();
		return $counts;
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->atomic(function () use ($userId): void {
			$this->deleteUserRows(self::ITEMS, $userId);
			$this->deleteUserRows(self::JOBS, $userId);
		}, $this->db);
	}

	/** @param array<string, mixed> $row */
	private static function jobOf(array $row): CopyJob {
		return new CopyJob(
			(int)$row['id'],
			(string)$row['user_id'],
			(string)$row['target'],
			(int)$row['target_id'],
			CopyMode::tryFrom((string)$row['mode']) ?? CopyMode::Whole,
			CopyConflict::tryFrom((string)$row['conflict']) ?? CopyConflict::Skip,
			(bool)$row['write_decisions'],
			(bool)$row['permanent'],
			CopyJobState::tryFrom((string)$row['state']) ?? CopyJobState::Failed,
			$row['reason'] === null ? null : (string)$row['reason'],
			(int)$row['total'],
			(int)$row['created_at'],
			(int)$row['updated_at'],
			$row['lease_until'] === null ? null : (int)$row['lease_until'],
		);
	}

	/** @param array<string, mixed> $row */
	private static function itemOf(array $row): CopyItem {
		$files = array_map(CopySource::fromArray(...), self::decoded($row['files']));
		return new CopyItem(
			(int)$row['id'],
			(int)$row['job_id'],
			(int)$row['position'],
			$files === [] ? [new CopySource(0, '', CopyFileKind::Rendered)] : $files,
			self::text($row['xmp']),
			CopyPhotoResult::tryFrom((string)$row['result']) ?? CopyPhotoResult::Failed,
			array_map(CopyFileOutcome::fromArray(...), self::decoded($row['outcomes'])),
			array_values(array_filter(self::decoded($row['created']), is_int(...))),
		);
	}

	/** @return list<mixed> the JSON list in the column, or none */
	private static function decoded(mixed $value): array {
		$text = self::text($value);
		/** @var mixed $list */
		$list = $text === null ? null : json_decode($text, true);
		return is_array($list) ? array_values($list) : [];
	}

	/** A text column, which some databases hand over as a stream. */
	private static function text(mixed $value): ?string {
		if (is_resource($value)) {
			$value = stream_get_contents($value);
		}
		return is_string($value) ? $value : null;
	}
}
