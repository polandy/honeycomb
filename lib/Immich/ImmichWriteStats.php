<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\StatsMetric;
use OCA\Honeycomb\Service\Stats\StatsCount;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCP\IUserManager;

/** Counts what a write wrote to Immich: each asset's change against what was last written (STATS-001.89). */
final class ImmichWriteStats {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private StatsService $stats,
		private IUserManager $users,
	) {
	}

	/** @param list<array{change: AssetChange, before: ?WrittenState, after: WrittenState}> $written the assets the write wrote */
	public function count(string $userId, array $written): void {
		$user = $this->users->get($userId);
		if ($user === null || $written === []) {
			return;
		}
		$counts = [];
		foreach ($written as ['change' => $change, 'before' => $before, 'after' => $after]) {
			$was = $before?->flag ?? Flag::Unflagged;
			$counts[] = new StatsCount(StatsMetric::PicturesDecided, ($after->flag !== Flag::Unflagged ? 1 : 0) - ($was !== Flag::Unflagged ? 1 : 0));
			$counts[] = new StatsCount(StatsMetric::PicturesPicked, ($after->flag === Flag::Picked ? 1 : 0) - ($was === Flag::Picked ? 1 : 0));
			$counts[] = new StatsCount(StatsMetric::PicturesRejected, ($after->flag === Flag::Rejected ? 1 : 0) - ($was === Flag::Rejected ? 1 : 0));
			$counts[] = new StatsCount(StatsMetric::RatingsSet, $after->rating !== ($before?->rating ?? 0) ? 1 : 0);
			$trashed = $change->trash ? 1 : ($change->restore && $was === Flag::Rejected ? -1 : 0);
			$counts[] = new StatsCount(StatsMetric::TrashPictures, $trashed);
			$counts[] = new StatsCount(StatsMetric::TrashFiles, $trashed);
		}
		$this->stats->count($user, ...$counts);
	}
}
