<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception as DbException;
use Psr\Log\LoggerInterface;

/** Removes the decision rows of assets Immich has not held at all for a week; one in its trash bin or archive keeps its row (IMMICH-003.12, .30, .31). */
final class ImmichVanishedAssets {
	private const int PAGE = 100;
	/** How long an asset is missing before its row goes. */
	private const int GRACE_SECONDS = 7 * 86_400;
	/** A run that finds more percent of the asked ids missing trusts none of its answers. */
	private const int MAX_MISSING_SHARE = 20;
	/** Below this many asked ids the share proves nothing. */
	private const int MIN_ASKED_FOR_SHARE = 10;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichSearchFilter $filter,
		private ImmichDecisionStore $store,
		private ITimeFactory $time,
		private LoggerInterface $logger,
	) {
	}

	/** The number of rows removed; an Immich that does not answer, or answers implausibly, leaves every row and mark. */
	public function sweep(Connection $connection): int {
		try {
			$missing = $this->missing($connection);
		} catch (ImmichException) {
			// ImmichClient has logged it; the next run asks again.
			return 0;
		}
		if ($missing === null) {
			$this->logger->warning('Immich connection {connection} answered a search by ids with an item without an id; the sweep changes nothing', ['connection' => $connection->id]);
			return 0;
		}
		$asked = count($missing);
		$missingCount = count(array_filter($missing));
		if ($asked >= self::MIN_ASKED_FOR_SHARE && $missingCount * 100 > $asked * self::MAX_MISSING_SHARE) {
			$this->logger->warning('Immich connection {connection} lists {missing} of {asked} asked assets as missing, too many to trust; the sweep changes nothing', ['connection' => $connection->id, 'missing' => $missingCount, 'asked' => $asked]);
			return 0;
		}
		return $this->mark($connection, $missing);
	}

	/**
	 * Whether Immich misses each of the connection's rows, or null for an answer not of the expected shape.
	 * @return ?array<string, bool> by asset id
	 */
	private function missing(Connection $connection): ?array {
		$missing = [];
		$after = null;
		do {
			$rows = $this->store->candidates($connection->user, $connection->id, $after, self::PAGE);
			$ids = array_map(static fn (AssetDecision $row): string => $row->assetId, $rows);
			if ($ids === []) {
				break;
			}
			$held = $this->held($connection, $ids);
			if ($held === null) {
				return null;
			}
			foreach ($ids as $id) {
				$missing[$id] = !isset($held[$id]);
			}
			$after = $ids[count($ids) - 1];
		} while (count($ids) === self::PAGE);
		return $missing;
	}

	/**
	 * Those of the ids Immich holds, as keys, or null when an item has no string id.
	 * @param non-empty-list<string> $ids
	 * @return ?array<string, true>
	 */
	private function held(Connection $connection, array $ids): ?array {
		$held = [];
		/** @var mixed $item */
		foreach ($this->client->search($connection, ['filter' => $this->filter->heldByIds($ids), 'size' => count($ids)])['items'] as $item) {
			$id = is_array($item) ? ($item['id'] ?? null) : null;
			if (!is_string($id)) {
				return null;
			}
			$held[$id] = true;
		}
		return $held;
	}

	/**
	 * Marks the missing rows, clears the found ones and removes those missing for the grace time; a database error removes nothing.
	 * @param array<string, bool> $missing by asset id
	 */
	private function mark(Connection $connection, array $missing): int {
		$now = $this->time->getTime();
		try {
			$since = $this->store->missingSince($connection->user, $connection->id, array_map(strval(...), array_keys(array_filter($missing))));
			$expired = array_map(strval(...), array_keys(array_filter($since, static fn (int $first): bool => $now - $first >= self::GRACE_SECONDS)));
			$this->store->markMissing($connection->user, $connection->id, $missing, $now);
			if ($expired !== []) {
				$this->store->remove($connection->user, $connection->id, $expired);
			}
		} catch (DbException $e) {
			$this->logger->error('Immich connection {connection}: the missing assets could not be marked; the sweep removed nothing', ['connection' => $connection->id, 'exception' => $e]);
			return 0;
		}
		return count($expired);
	}
}
