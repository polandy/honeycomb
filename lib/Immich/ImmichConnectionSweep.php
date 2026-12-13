<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Service\ImmichCopy\CopyRecordStore;
use OCP\AppFramework\Utility\ITimeFactory;

/** Removes the rows and positions of connections the file has not named for their user for 30 days or that point elsewhere now, and the rows of deleted assets (IMMICH-003.10, .12, .18, .29, .32). */
final class ImmichConnectionSweep {
	/** How long the rows of a connection gone from the file stay, so an admin can adopt them (ADR 0085). */
	public const int RETIRED_GRACE_SECONDS = 30 * 86_400;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private Connections $connections,
		private ImmichDecisionStore $store,
		private ImmichPositionStore $positions,
		private ImmichConnectionFingerprints $fingerprints,
		private ImmichVanishedAssets $vanished,
		private ImmichRetiredStore $retired,
		private AlbumDoneStore $albumDone,
		private CopyRecordStore $copies,
		private ImmichConnectionRows $rows,
		private ITimeFactory $time,
	) {
	}

	/** The number of decision rows removed; a file not configured, missing or invalid sweeps nothing (IMMICH-003.11). */
	public function sweep(): int {
		try {
			$connections = $this->connections->all();
		} catch (ImmichException) {
			// Connections has logged a broken file; without a valid file no row is known to be gone.
			return 0;
		}
		$fingerprints = $this->fingerprints->check($connections);
		$configured = array_map(static fn (Connection $connection): array => [$connection->id, $connection->user], $connections);
		[$waiting, $expired] = $this->retiredConnections($configured);
		$kept = $waiting;
		foreach ($connections as $connection) {
			if (!in_array($connection->id, $fingerprints['changed'], true)) {
				$kept[] = [$connection->id, $connection->user];
			}
		}
		$this->positions->keepOnly($kept);
		$this->albumDone->keepOnly($kept);
		$this->copies->keepOnly($kept);
		$removed = $this->store->keepOnly($kept);
		foreach ($expired as $record) {
			$this->retired->remove($record->userId, $record->connectionId);
		}
		$this->fingerprints->remember($fingerprints['current']);
		foreach ($connections as $connection) {
			$removed += $this->vanished->sweep($connection);
		}
		return $removed;
	}

	/**
	 * Records the connections first found gone, drops the records of those back or without rows, and splits the rest by the grace period.
	 * @param list<array{string, string}> $configured (connection id, user id)
	 * @return array{list<array{string, string}>, list<RetiredConnection>} the pairs still within it, and the records past it
	 */
	private function retiredConnections(array $configured): array {
		$now = $this->time->getTime();
		$stored = $this->rows->connections();
		foreach ($stored as [$connectionId, $userId]) {
			if (!in_array([$connectionId, $userId], $configured, true)) {
				$this->retired->retire($userId, $connectionId, $now);
			}
		}
		$waiting = [];
		$expired = [];
		foreach ($this->retired->all() as $record) {
			$pair = [$record->connectionId, $record->userId];
			if (in_array($pair, $configured, true) || !in_array($pair, $stored, true)) {
				$this->retired->remove($record->userId, $record->connectionId);
			} elseif ($now - $record->retiredAt >= self::RETIRED_GRACE_SECONDS) {
				$expired[] = $record;
			} else {
				$waiting[] = $pair;
			}
		}
		return [$waiting, $expired];
	}
}
