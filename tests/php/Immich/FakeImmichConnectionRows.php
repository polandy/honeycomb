<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\Adoption;
use OCA\Honeycomb\Immich\ImmichConnectionRows;
use OCA\Honeycomb\Immich\ImmichPosition;
use OCA\Honeycomb\Tests\Service\FakeCopyRecordStore;
use OCA\Honeycomb\Tests\Service\FakeDbException;
use OCP\DB\Exception as DbException;

/** The connections' rows across the fake decision, position, album and copy stores. */
final class FakeImmichConnectionRows implements ImmichConnectionRows {
	/** How many `adopt()` calls still fail, as the classification job winning the rows would. */
	public int $conflicts = 0;

	public function __construct(
		private FakeImmichDecisionStore $decisions,
		private FakeImmichPositionStore $positions,
		private ?FakeAlbumDoneStore $albumDone = null,
		private ?FakeCopyRecordStore $copies = null,
	) {
	}

	#[\Override]
	public function connections(): array {
		$pairs = [];
		foreach ($this->decisions->rows as $row) {
			$pairs[] = [$row['connection'], $row['user']];
		}
		foreach ($this->positions->rows as $userId => $positions) {
			foreach (array_keys($positions) as $connectionId) {
				$pairs[] = [$connectionId, $userId];
			}
		}
		foreach ([...array_keys($this->albumDone->rows ?? []), ...array_keys($this->copies->rows ?? [])] as $key) {
			[$userId, $connectionId] = explode('/', $key);
			$pairs[] = [$connectionId, $userId];
		}
		return array_values(array_unique($pairs, SORT_REGULAR));
	}

	#[\Override]
	public function decisionCount(string $userId, string $connectionId): int {
		return count($this->of($userId, $connectionId));
	}

	#[\Override]
	public function plan(string $userId, string $from, string $to): Adoption {
		$moving = $this->moving($userId, $from, $to);
		$position = isset($this->positions->rows[$userId][$from]) && !isset($this->positions->rows[$userId][$to]);
		return new Adoption(count($moving), $this->decisionCount($userId, $from) - count($moving), $position ? 1 : 0);
	}

	#[\Override]
	public function adopt(string $userId, string $from, string $to): Adoption {
		if ($this->conflicts > 0) {
			--$this->conflicts;
			throw new FakeDbException(DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION);
		}
		$adoption = $this->plan($userId, $from, $to);
		foreach ($this->moving($userId, $from, $to) as $key => $assetId) {
			$this->decisions->rows["$to/$assetId"] = ['connection' => $to] + $this->decisions->rows[$key];
			unset($this->decisions->rows[$key]);
		}
		if ($adoption->positions === 1) {
			$old = $this->positions->rows[$userId][$from];
			unset($this->positions->rows[$userId][$from]);
			$this->positions->rows[$userId][$to] = new ImmichPosition($to, $old->assetId, $old->takenAt, $old->decided, $old->total, $old->updatedAt);
		}
		return $adoption;
	}

	/** @return array<string, string> the asset ids of the user's rows under the connection, by row key */
	private function of(string $userId, string $connectionId): array {
		$assetIds = [];
		foreach ($this->decisions->rows as $key => $row) {
			if ($row['user'] === $userId && $row['connection'] === $connectionId) {
				$assetIds[$key] = $row['decision']->assetId;
			}
		}
		return $assetIds;
	}

	/** @return array<string, string> the asset ids that would move, by row key */
	private function moving(string $userId, string $from, string $to): array {
		return array_filter($this->of($userId, $from), fn (string $assetId): bool => !isset($this->decisions->rows["$to/$assetId"]));
	}
}
