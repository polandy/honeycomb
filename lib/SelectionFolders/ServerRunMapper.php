<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\WorkerLease;
use OCP\DB\QueryBuilder\ICompositeExpression;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The server runs in `honeycomb_selfolders_runs`, one row per user and kind (ADR 0129). */
final readonly class ServerRunMapper implements ServerRunStore {
	private const string TABLE = 'honeycomb_selfolders_runs';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function load(string $userId, string $kind): ?ServerRun {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from(self::TABLE)->where($this->isRun($query, $userId, $kind));
		$result = $query->executeQuery();
		$row = $result->fetch();
		$result->closeCursor();
		if (!is_array($row)) {
			return null;
		}
		$lease = $row['lease_token'] === null ? null : new WorkerLease((string)$row['lease_token'], (int)$row['lease_until']);
		return new ServerRun($kind, (string)$row['run_id'], RunState::from((string)$row['state']), RunState::tryFrom((string)$row['asked']), (int)$row['failures'], $lease);
	}

	#[\Override]
	public function save(string $userId, ServerRun $run): void {
		$exists = $this->load($userId, $run->kind) !== null;
		$query = $this->db->getQueryBuilder();
		$values = [
			'run_id' => $query->createNamedParameter($run->id),
			'state' => $query->createNamedParameter($run->state->value),
			'asked' => $query->createNamedParameter($run->asked?->value),
			'failures' => $query->createNamedParameter($run->failures, IQueryBuilder::PARAM_INT),
			'lease_token' => $query->createNamedParameter($run->lease?->token),
			'lease_until' => $query->createNamedParameter($run->lease?->until, $run->lease === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
		];
		if (!$exists) {
			$query->insert(self::TABLE)->values(['user_id' => $query->createNamedParameter($userId), 'kind' => $query->createNamedParameter($run->kind), ...$values])->executeStatement();
			return;
		}
		$query->update(self::TABLE);
		foreach ($values as $column => $value) {
			$query->set($column, $value);
		}
		$query->where($this->isRun($query, $userId, $run->kind))->executeStatement();
	}

	#[\Override]
	public function forget(string $userId, string $kind): void {
		$query = $this->db->getQueryBuilder();
		$query->delete(self::TABLE)->where($this->isRun($query, $userId, $kind))->executeStatement();
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$query = $this->db->getQueryBuilder();
		$query->delete(self::TABLE)->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))->executeStatement();
	}

	#[\Override]
	public function usersRunning(string $kind): array {
		$query = $this->db->getQueryBuilder();
		$query->select('user_id')->from(self::TABLE)
			->where($query->expr()->eq('kind', $query->createNamedParameter($kind)))
			->andWhere($query->expr()->eq('state', $query->createNamedParameter(RunState::Running->value)))
			->orderBy('id');
		$result = $query->executeQuery();
		$users = array_map(strval(...), $result->fetchAll(\PDO::FETCH_COLUMN));
		$result->closeCursor();
		return $users;
	}

	/** The condition of the user's run of the kind. */
	private function isRun(IQueryBuilder $query, string $userId, string $kind): ICompositeExpression {
		return $query->expr()->andX($query->expr()->eq('user_id', $query->createNamedParameter($userId)), $query->expr()->eq('kind', $query->createNamedParameter($kind)));
	}
}
