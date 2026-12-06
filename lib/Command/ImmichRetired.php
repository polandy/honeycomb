<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Command;

use OCA\Honeycomb\Immich\ImmichConnectionRows;
use OCA\Honeycomb\Immich\ImmichConnectionSweep;
use OCA\Honeycomb\Immich\ImmichRetiredStore;
use OCP\AppFramework\Utility\ITimeFactory;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `occ honeycomb:immich:retired`: lists the connections gone from the file whose rows wait for the sweep, with the days left (IMMICH-003.33).
 * @psalm-suppress UnusedClass Nextcloud registers it from `info.xml`.
 */
final class ImmichRetired extends Command {
	private const string NAME = 'honeycomb:immich:retired';
	private const int DAY = 86_400;

	public function __construct(
		private ImmichRetiredStore $retired,
		private ImmichConnectionRows $rows,
		private ITimeFactory $time,
	) {
		parent::__construct(self::NAME);
	}

	#[\Override]
	protected function configure(): void {
		$this->setDescription('Lists the Immich connections gone from the connections file whose decisions the daily job removes after 30 days.');
	}

	#[\Override]
	protected function execute(InputInterface $input, OutputInterface $output): int {
		$retired = $this->retired->all();
		if ($retired === []) {
			$output->writeln('No retired Immich connections.');
			return self::SUCCESS;
		}
		$now = $this->time->getTime();
		foreach ($retired as $connection) {
			$rows = $this->rows->decisionCount($connection->userId, $connection->connectionId);
			$days = max(0, (int)ceil(($connection->retiredAt + ImmichConnectionSweep::RETIRED_GRACE_SECONDS - $now) / self::DAY));
			$output->writeln(sprintf(
				'%s/%s: %d decision row%s, retired %s, %d day%s left',
				$connection->userId,
				$connection->connectionId,
				$rows,
				$rows === 1 ? '' : 's',
				gmdate('Y-m-d', $connection->retiredAt),
				$days,
				$days === 1 ? '' : 's',
			));
		}
		return self::SUCCESS;
	}
}
