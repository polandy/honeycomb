<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** Removes the rows and positions of connections the file no longer names for their user or that point elsewhere now, and the rows of deleted assets (IMMICH-003.10, .12, .18, .29). */
final class ImmichConnectionSweep {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private Connections $connections,
		private ImmichDecisionStore $store,
		private ImmichPositionStore $positions,
		private ImmichConnectionFingerprints $fingerprints,
		private ImmichVanishedAssets $vanished,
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
		$kept = [];
		foreach ($connections as $connection) {
			if (!in_array($connection->id, $fingerprints['changed'], true)) {
				$kept[] = [$connection->id, $connection->user];
			}
		}
		$this->positions->keepOnly($kept);
		$removed = $this->store->keepOnly($kept);
		$this->fingerprints->remember($fingerprints['current']);
		foreach ($connections as $connection) {
			$removed += $this->vanished->sweep($connection);
		}
		return $removed;
	}
}
