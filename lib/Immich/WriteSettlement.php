<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCP\AppFramework\Utility\ITimeFactory;

/** Stores what a write wrote as soon as the last call of an asset went through, so a stopped request loses nothing it did (IMMICH-004.38). */
final class WriteSettlement {
	private const string ARCHIVE = 'archive';
	private const string TIMELINE = 'timeline';

	/** @var array<string, int> the calls each asset still waits for */
	private array $remaining = [];

	/**
	 * @param array<string, AssetChange> $changes
	 * @param array<string, AssetDecision> $decisions the saved decisions of the assets that have one
	 */
	public function __construct(
		private Connection $connection,
		private ImmichDecisionStore $store,
		private ITimeFactory $time,
		private WriteCounter $stats,
		private array $changes,
		private array $decisions,
	) {
	}

	/** Expects the calls for the asset, and stores it at once when it has none. */
	public function expect(string $assetId, int $calls): void {
		$this->remaining[$assetId] = $calls;
		$this->settle($calls === 0 ? [$assetId] : []);
	}

	/**
	 * Counts one call of each asset as done and stores those that have no call left.
	 * @param non-empty-list<string> $assetIds
	 */
	public function done(array $assetIds): void {
		$last = [];
		foreach ($assetIds as $assetId) {
			if (--$this->remaining[$assetId] === 0) {
				$last[] = $assetId;
			}
		}
		$this->settle($last);
	}

	/** @param list<string> $assetIds */
	private function settle(array $assetIds): void {
		$kept = [];
		$written = [];
		$hidden = [];
		$counted = [];
		foreach ($assetIds as $assetId) {
			$change = $this->changes[$assetId];
			$stored = $this->decisions[$assetId];
			$decision = $this->unflagged($change->keptUpdatedAt === null ? $stored : $this->kept($stored, $change), $change);
			if ($decision !== $stored) {
				$kept[] = $decision;
			}
			$hidden += $this->hiding($assetId, $change);
			$written[$assetId] = new WrittenState($decision->flag, $decision->rating, $change->immichRating);
			$counted[] = ['change' => $change, 'before' => $stored->written, 'after' => $written[$assetId]];
		}
		if ($written === []) {
			return;
		}
		if ($kept !== []) {
			$this->store->save($this->connection->user, $this->connection->id, $kept, $this->time->getTime());
		}
		$this->store->markWritten($this->connection->user, $this->connection->id, $written);
		$this->store->markHidden($this->connection->user, $this->connection->id, $hidden);
		$this->stats->count($this->connection->user, $counted);
	}

	/**
	 * Whether the written change put the asset into Immich's trash bin or archive, or took it out; nothing when it did neither.
	 * @return array<string, bool>
	 */
	private function hiding(string $id, AssetChange $change): array {
		return match (true) {
			$change->trash, ($change->fields['visibility'] ?? null) === self::ARCHIVE => [$id => true],
			$change->restore, ($change->fields['visibility'] ?? null) === self::TIMELINE => [$id => false],
			default => [],
		};
	}

	/** The decision unflagged when the restore unflags a reject, the undo of a trash (IMMICH-004.34). */
	private function unflagged(AssetDecision $decision, AssetChange $change): AssetDecision {
		if (!$change->unflag || $decision->flag !== Flag::Rejected) {
			return $decision;
		}
		return new AssetDecision($decision->assetId, $decision->rating, $decision->colourLabel, Flag::Unflagged, $decision->keepRaw,
			$decision->takenAt, $decision->cameraModel, $decision->kind, $decision->assetUpdatedAt, $decision->written);
	}

	/** The decision with Immich's rating, −1 and none as no stars, and the `updatedAt` its check answered. */
	private function kept(AssetDecision $decision, AssetChange $change): AssetDecision {
		return new AssetDecision($decision->assetId, max($change->immichRating ?? 0, 0), $decision->colourLabel, $decision->flag, $decision->keepRaw,
			$decision->takenAt, $decision->cameraModel, $decision->kind, (string)$change->keptUpdatedAt, $decision->written);
	}
}
