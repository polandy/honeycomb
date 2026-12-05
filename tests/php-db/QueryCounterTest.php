<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\Server;

/** The query counter the scale budgets rely on, so they cannot pass by counting nothing. */
final class QueryCounterTest extends DbTestCase {
	private const int QUERIES = 3;

	public function testCountsEveryQueryOfTheRunAndAnswersItsResult(): void {
		$counter = new QueryCounter(Server::get(IConfig::class));

		[$result, $queries] = $counter->count(function (): string {
			for ($i = 0; $i < self::QUERIES; $i++) {
				$query = $this->db->getQueryBuilder();
				$query->select('id')->from('honeycomb_decisions')->where($query->expr()->eq('file_id', $query->createNamedParameter($i, IQueryBuilder::PARAM_INT)));
				$query->executeQuery()->closeCursor();
			}
			return $this->db->getDatabaseProvider();
		});

		$this->assertSame(self::QUERIES, $queries);
		$this->assertSame($this->db->getDatabaseProvider(), $result);
	}

	public function testCountsNoQueryOfARunWithoutOneAndLeavesTheLogOff(): void {
		$config = Server::get(IConfig::class);

		[, $queries] = (new QueryCounter($config))->count(static fn (): int => 0);

		$this->assertSame(0, $queries);
		$this->assertSame('', $config->getSystemValueString(QueryCounter::LOG_KEY));
	}
}
