<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Domain\Store\StatsStore;
use OCA\Honeycomb\Service\Stats\StatsDay;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJob;
use OCP\BackgroundJob\TimedJob;
use OCP\DB\Exception as DbException;
use Psr\Log\LoggerInterface;

/** Removes the statistics rows of days older than the retention limit once a day (STATS-001.92, ADR 0075). */
final class PruneStatistics extends TimedJob {
	private const int DAY = 86_400;
	private const string RETENTION = 'P10Y';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		private ITimeFactory $clock,
		private StatsStore $store,
		private LoggerInterface $logger,
	) {
		parent::__construct($clock);
		$this->setInterval(self::DAY);
		$this->setTimeSensitivity(IJob::TIME_INSENSITIVE);
	}

	/** @param mixed $argument none, the job is registered by `info.xml` */
	#[\Override]
	protected function run($argument): void {
		$today = \DateTimeImmutable::createFromMutable($this->clock->getDateTime('now', new \DateTimeZone('UTC')))->setTime(0, 0);
		$limit = $today->sub(new \DateInterval(self::RETENTION))->format(StatsDay::FORMAT);
		try {
			$removed = $this->store->deleteBefore($limit);
		} catch (DbException $e) {
			$this->logger->error('Could not remove the statistics rows older than the retention limit', ['exception' => $e]);
			return;
		}
		if ($removed > 0) {
			$this->logger->info("Removed {$removed} statistics rows older than {$limit}");
		}
	}
}
