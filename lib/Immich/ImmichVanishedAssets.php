<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** Removes the decision rows of assets Immich no longer holds at all; one in its trash bin or archive keeps its row (IMMICH-003.12). */
final class ImmichVanishedAssets {
	private const int PAGE = 100;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichSearchFilter $filter,
		private ImmichDecisionStore $store,
	) {
	}

	/** The number of rows removed; an Immich that does not answer leaves every row. */
	public function sweep(Connection $connection): int {
		$removed = 0;
		$after = null;
		try {
			do {
				$rows = $this->store->candidates($connection->user, $connection->id, $after, self::PAGE);
				$ids = array_map(static fn (AssetDecision $row): string => $row->assetId, $rows);
				$removed += $this->removeGone($connection, $ids);
				$after = $ids === [] ? null : $ids[count($ids) - 1];
			} while (count($ids) === self::PAGE);
		} catch (ImmichException) {
			// ImmichClient has logged it; the next run asks again.
		}
		return $removed;
	}

	/** @param list<string> $ids */
	private function removeGone(Connection $connection, array $ids): int {
		if ($ids === []) {
			return 0;
		}
		$held = $this->client->search($connection, ['filter' => $this->filter->heldByIds($ids), 'size' => count($ids)])['items'];
		$heldIds = array_map(static fn (mixed $item): mixed => is_array($item) ? ($item['id'] ?? null) : null, $held);
		$gone = array_values(array_diff($ids, $heldIds));
		if ($gone !== []) {
			$this->store->remove($connection->user, $connection->id, $gone);
		}
		return count($gone);
	}
}
