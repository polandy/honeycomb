<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCP\AppFramework\Utility\ITimeFactory;

/**
 * Sends one block of the write plan's changes to Immich and stores what it wrote and the ratings kept from Immich (IMMICH-004.19 to .21, .29).
 * @psalm-type WriteResult = array{assetId: string, state: 'written'}|array{assetId: string, state: 'failed', error: string}
 */
final class ImmichWrite {
	private const string ARCHIVE = 'archive';
	private const string TIMELINE = 'timeline';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichDecisionStore $store,
		private ITimeFactory $time,
		private WriteCounter $stats,
	) {
	}

	/**
	 * Trashes, restores and updates the assets, and answers each one's result in the asked order.
	 * @return array{results: list<WriteResult>}
	 */
	public function write(Connection $connection, mixed $assets): array {
		$changes = $this->changes($assets);
		$decisions = $this->store->find($connection->user, $connection->id, array_keys($changes));
		$progress = new WriteProgress();
		foreach ($changes as $id => $change) {
			$flag = ($decisions[$id] ?? null)?->flag;
			if ($flag === null) {
				$progress->fail($id, ImmichError::UnknownAsset);
			} elseif ($change->trash && $flag !== Flag::Rejected) {
				$progress->fail($id, ImmichError::Request);
			}
		}
		$this->inBulk($progress, $this->pending($changes, $progress, static fn (AssetChange $change): bool => $change->trash),
			fn (array $ids) => $this->client->trash($connection, $ids));
		$this->inBulk($progress, $this->pending($changes, $progress, static fn (AssetChange $change): bool => $change->restore),
			fn (array $ids) => $this->client->restore($connection, $ids));
		foreach ($this->pending($changes, $progress, static fn (AssetChange $change): bool => $change->fields !== []) as $id) {
			/** @var non-empty-array<string, bool|int|string|null> $fields the filter keeps only changes with fields */
			$fields = $changes[$id]->fields;
			$progress->call([$id], fn () => $this->client->update($connection, $id, $fields));
		}
		$kept = [];
		$hidden = [];
		$written = [];
		$counted = [];
		$results = [];
		foreach ($changes as $id => $change) {
			$error = $progress->error($id);
			if ($error === null) {
				$decision = $this->unflagged($change->keptUpdatedAt === null ? $decisions[$id] : $this->kept($decisions[$id], $change), $change);
				if ($decision !== $decisions[$id]) {
					$kept[] = $decision;
				}
				$hidden += $this->hiding($id, $change);
				$written[$id] = new WrittenState($decision->flag, $decision->rating, $change->immichRating);
				$counted[] = ['change' => $change, 'before' => $decisions[$id]->written, 'after' => $written[$id]];
			}
			$results[] = $error === null ? ['assetId' => $id, 'state' => 'written'] : ['assetId' => $id, 'state' => 'failed', 'error' => $error->value];
		}
		if ($kept !== []) {
			$this->store->save($connection->user, $connection->id, $kept, $this->time->getTime());
		}
		$this->store->markWritten($connection->user, $connection->id, $written);
		$this->store->markHidden($connection->user, $connection->id, $hidden);
		$this->stats->count($connection->user, $counted);
		return ['results' => $results];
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

	/**
	 * The asked changes by asset id: a list of one to 100 changes of distinct assets, else a bad request.
	 * @return non-empty-array<string, AssetChange>
	 */
	private function changes(mixed $assets): array {
		if (!is_array($assets) || $assets === [] || !array_is_list($assets) || count($assets) > ImmichWriteCheck::BLOCK) {
			throw new ImmichException(ImmichError::Request);
		}
		$changes = [];
		/** @var mixed $raw */
		foreach ($assets as $raw) {
			$change = AssetChange::fromRequest($raw);
			if (isset($changes[$change->assetId])) {
				throw new ImmichException(ImmichError::Request);
			}
			$changes[$change->assetId] = $change;
		}
		return $changes;
	}

	/**
	 * The ids of the assets that want the call and have not failed, in the asked order.
	 * @param array<string, AssetChange> $changes
	 * @param callable(AssetChange): bool $wanted
	 * @return list<string>
	 */
	private function pending(array $changes, WriteProgress $progress, callable $wanted): array {
		return array_map(strval(...), array_keys(array_filter($changes,
			static fn (AssetChange $change): bool => $wanted($change) && !$progress->hasFailed($change->assetId))));
	}

	/**
	 * One bulk call for the assets; when Immich refuses an asset of it, the call is repeated per asset (IMMICH-004.10).
	 * @param list<string> $ids
	 * @param callable(non-empty-list<string>): void $call
	 */
	private function inBulk(WriteProgress $progress, array $ids, callable $call): void {
		if ($ids === [] || $progress->call($ids, static fn () => $call($ids))
			|| count($ids) === 1 || $progress->error($ids[0]) !== ImmichError::UnknownAsset) {
			return;
		}
		foreach ($ids as $id) {
			$progress->call([$id], static fn () => $call([$id]));
		}
	}
}
