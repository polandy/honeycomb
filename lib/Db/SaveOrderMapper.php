<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\SaveOrder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Keeps the last save order that wrote each file in `honeycomb_save_order` (ADR 0116). */
final class SaveOrderMapper {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_save_order';
	private const int IN_CHUNK = 1_000;
	private const array COLUMNS = [
		'file_id' => IQueryBuilder::PARAM_INT,
		'session' => IQueryBuilder::PARAM_STR,
		'seq' => IQueryBuilder::PARAM_INT,
		'seen_at' => IQueryBuilder::PARAM_INT,
	];

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * Takes `$order` for each file unless a newer save of the same page holds it, and answers those superseded; runs inside the caller's transaction, whose row locks order two saves of one file.
	 * @param list<int> $fileIds
	 * @return list<int> the file ids a newer save of the page holds
	 * @throws \OCP\DB\Exception
	 */
	public function claim(SaveOrder $order, array $fileIds): array {
		$this->prune($order->seenAt - SaveOrder::KEPT_SECONDS);
		$superseded = [];
		$missing = [];
		foreach (array_chunk($fileIds, self::IN_CHUNK) as $chunk) {
			$this->update($order, $chunk);
			$held = $this->held($chunk);
			foreach ($chunk as $fileId) {
				$stored = $held[$fileId] ?? null;
				if ($stored === null) {
					$missing[] = $fileId;
				} elseif ($stored->supersedes($order)) {
					$superseded[] = $fileId;
				}
			}
		}
		// A save of the same file inserting meanwhile hits the unique key, and RetryOnConflict runs the save again.
		$this->insertRows(new InsertStatements(self::TABLE, self::COLUMNS), array_map(static fn (int $fileId): array => ['file_id' => $fileId, 'session' => $order->session, 'seq' => $order->seq, 'seen_at' => $order->seenAt], $missing));
		return $superseded;
	}

	/** @param list<int> $chunk */
	private function update(SaveOrder $order, array $chunk): void {
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		$query->update(self::TABLE)
			->set('session', $query->createNamedParameter($order->session))
			->set('seq', $query->createNamedParameter($order->seq, IQueryBuilder::PARAM_INT))
			->set('seen_at', $query->createNamedParameter($order->seenAt, IQueryBuilder::PARAM_INT))
			->where($expr->in('file_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($expr->orX(
				$expr->neq('session', $query->createNamedParameter($order->session)),
				$expr->lte('seq', $query->createNamedParameter($order->seq, IQueryBuilder::PARAM_INT)),
			))
			->executeStatement();
	}

	/**
	 * @param list<int> $chunk
	 * @return array<int, SaveOrder> by file id
	 */
	private function held(array $chunk): array {
		$query = $this->db->getQueryBuilder();
		$query->select('file_id', 'session', 'seq', 'seen_at')->from(self::TABLE)
			->where($query->expr()->in('file_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
		$held = [];
		$result = $query->executeQuery();
		/** @var array{file_id: int|string, session: string, seq: int|string, seen_at: int|string} $row */
		foreach ($result->fetchAll() as $row) {
			$held[(int)$row['file_id']] = new SaveOrder($row['session'], (int)$row['seq'], (int)$row['seen_at']);
		}
		$result->closeCursor();
		return $held;
	}

	/** Removes the orders seen before `$before`. */
	private function prune(int $before): void {
		$query = $this->db->getQueryBuilder();
		$query->delete(self::TABLE)
			->where($query->expr()->lt('seen_at', $query->createNamedParameter($before, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}
}
