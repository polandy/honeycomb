<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\PruneStatistics;
use OCA\Honeycomb\Domain\StatsMetric;
use OCA\Honeycomb\Tests\Service\FakeDbException;
use OCA\Honeycomb\Tests\Service\FakeStatsStore;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class PruneStatisticsTest extends TestCase {
	private function job(FakeStatsStore $store, LoggerInterface $logger): PruneStatistics {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getDateTime')->willReturn(new \DateTimeImmutable('2026-12-05', new \DateTimeZone('UTC')));
		return new PruneStatistics($time, $store, $logger);
	}

	private function run(PruneStatistics $job): void {
		(new \ReflectionMethod($job, 'run'))->invoke($job, null);
	}

	public function testRunsOnceADayAtAnyTime(): void {
		$job = $this->job(new FakeStatsStore(), $this->createStub(LoggerInterface::class));

		$this->assertSame(86_400, $job->getInterval());
		$this->assertFalse($job->isTimeSensitive());
	}

	// spec: STATS-001.92
	public function testRemovesTheDaysBeforeTheRetentionOfEveryUserAndKeepsTheLimitDay(): void {
		$store = new FakeStatsStore();
		$store->add('alice', '2016-12-04', StatsMetric::PicturesDecided, 1);
		$store->add('bob', '2016-12-04', StatsMetric::PicturesDecided, 2);
		$store->add('alice', '2016-12-05', StatsMetric::PicturesDecided, 3);
		$store->add('alice', '2026-12-05', StatsMetric::PicturesDecided, 4);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('info')->with($this->stringContains('2 statistics rows'));

		$this->run($this->job($store, $logger));

		$this->assertSame(['alice' => ['2016-12-05' => ['pictures_decided' => 3], '2026-12-05' => ['pictures_decided' => 4]]], $store->rows);
	}

	// spec: STATS-001.92
	public function testLogsNothingWhenNoRowIsOldEnough(): void {
		$store = new FakeStatsStore();
		$store->add('alice', '2026-12-05', StatsMetric::PicturesDecided, 4);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->never())->method('info');

		$this->run($this->job($store, $logger));

		$this->assertCount(1, $store->rows['alice']);
	}

	public function testALeapDayTodayStillFindsTheLimitDay(): void {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getDateTime')->willReturn(new \DateTimeImmutable('2028-02-29', new \DateTimeZone('UTC')));
		$store = new FakeStatsStore();
		$store->add('alice', '2018-02-28', StatsMetric::PicturesDecided, 1);
		$store->add('alice', '2018-03-01', StatsMetric::PicturesDecided, 1);

		$job = new PruneStatistics($time, $store, $this->createStub(LoggerInterface::class));
		$this->run($job);

		$this->assertSame(['2018-03-01'], array_keys($store->rows['alice']));
	}

	public function testALoggedFailureDoesNotEscape(): void {
		$store = new FakeStatsStore();
		$store->deleteFailure = new FakeDbException(\OCP\DB\Exception::REASON_DATABASE_OBJECT_NOT_FOUND);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->stringContains('statistics'), $this->callback(fn (array $context): bool => $context['exception'] instanceof FakeDbException));

		$this->run($this->job($store, $logger));
	}
}
