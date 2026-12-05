<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Domain\Store\FileRowStores;
use OCA\Honeycomb\Immich\ImmichConnectionSweep;
use OCA\Honeycomb\Service\App\AppVisits;
use OCA\Honeycomb\Service\Lifecycle\BackgroundJobName;
use OCA\Honeycomb\Service\Lifecycle\EmptySeriesSweep;
use OCA\Honeycomb\Service\Lifecycle\JobRuns;
use OCA\Honeycomb\Service\Lifecycle\VanishedFileSweep;
use OCA\Honeycomb\Service\Move\StrandedMoves;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJob;
use OCP\BackgroundJob\TimedJob;
use OCP\DB\Exception as DbException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Removes the flag, visual hash, series member and XMP cache rows of files deleted for good, then the series left empty and the Immich decisions of connections that left the file, once a day, and warns of files a replacing move left under its temporary name (ADR 0024, ADR 0027, ADR 0040, ADR 0043, ADR 0080). */
final class SweepVanishedRows extends TimedJob {
	private const int DAY = 86_400;

	private ?DbException $failure = null;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private FileRowStores $stores,
		private VanishedFileSweep $sweep,
		private EmptySeriesSweep $emptySeries,
		private ImmichConnectionSweep $connectionSweep,
		private LoggerInterface $logger,
		private JobRuns $runs,
		private StrandedMoves $stranded,
		private AppVisits $visits,
		private IUserManager $users,
	) {
		parent::__construct($time);
		$this->setInterval(self::DAY);
		$this->setTimeSensitivity(IJob::TIME_INSENSITIVE);
	}

	/** @param mixed $argument none, the job is registered by `info.xml` */
	#[\Override]
	protected function run($argument): void {
		$this->failure = null;
		foreach ($this->stores->all() as $entry) {
			try {
				$removed = $this->sweep->sweep($entry->cursorKey, $entry->store);
			} catch (DbException $e) {
				$this->failure = $e;
				$this->logger->error("Could not remove the {$entry->kind} rows of files deleted for good", ['exception' => $e]);
				continue;
			}
			if ($removed > 0) {
				$this->logger->info("Removed {$removed} {$entry->kind} rows of files deleted for good");
			}
		}
		$this->removeEmptySeries();
		$this->removeLeftConnections();
		$this->countStrandedMoves();
		$this->failure === null ? $this->runs->succeeded(BackgroundJobName::Sweep) : $this->runs->failed(BackgroundJobName::Sweep, $this->failure);
	}

	/** After the member rows, so a series that lost its last member goes in the same run. */
	private function removeEmptySeries(): void {
		try {
			$removed = $this->emptySeries->sweep();
		} catch (DbException $e) {
			$this->failure = $e;
			$this->logger->error('Could not remove the series without members', ['exception' => $e]);
			return;
		}
		if ($removed > 0) {
			$this->logger->info("Removed {$removed} series without members");
		}
	}

	/** Rows of a connection the valid file no longer names for its user (IMMICH-003.10). */
	private function removeLeftConnections(): void {
		try {
			$removed = $this->connectionSweep->sweep();
		} catch (DbException $e) {
			$this->failure = $e;
			$this->logger->error('Could not remove the Immich decision rows of connections that left the connections file', ['exception' => $e]);
			return;
		}
		if ($removed > 0) {
			$this->logger->info("Removed {$removed} Immich decision rows of connections that left the connections file");
		}
	}

	/** Only counts: a restore is the admin's step with `occ honeycomb:move:recover` (MOVE-002.19). */
	private function countStrandedMoves(): void {
		$count = 0;
		foreach ($this->visits->visitors() as $userId) {
			$user = $this->users->get($userId);
			if ($user === null) {
				continue;
			}
			try {
				$count += count($this->stranded->find($user));
			} catch (NotFoundException|NotPermittedException|StorageNotAvailableException $e) {
				$this->logger->warning('Could not look for files a replacing move left under their temporary name', ['user' => $userId, 'exception' => $e]);
			}
		}
		if ($count > 0) {
			$this->logger->warning('Files of a replacing move wait under their temporary name; restore them with occ honeycomb:move:recover', ['count' => $count]);
		}
	}
}
