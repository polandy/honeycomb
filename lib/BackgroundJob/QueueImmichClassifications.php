<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Immich\KindClassification;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJob;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\TimedJob;

/** Queues the classification of each Immich connection whose interval is over or whose pass was cut off, once an hour (IMMICH-006, ADR 0077). */
final class QueueImmichClassifications extends TimedJob {
	private const int HOUR = 3_600;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private Connections $connections,
		private KindClassification $classification,
		private IJobList $jobs,
	) {
		parent::__construct($time);
		$this->setInterval(self::HOUR);
		// Not left to the maintenance window, so the admin's interval holds (IMMICH-006.18).
		$this->setTimeSensitivity(IJob::TIME_SENSITIVE);
	}

	/** @param mixed $argument none, the job is registered by `info.xml` */
	#[\Override]
	protected function run($argument): void {
		try {
			$connections = $this->connections->all();
		} catch (ImmichException) {
			// Without a file there is nothing to classify; Connections has logged a broken one.
			return;
		}
		foreach ($connections as $connection) {
			$run = ClassifyImmichAssets::argument($connection->user, $connection->id);
			if (!$this->jobs->has(ClassifyImmichAssets::class, $run) && $this->classification->isDue($connection)) {
				$this->jobs->add(ClassifyImmichAssets::class, $run);
			}
		}
	}
}
