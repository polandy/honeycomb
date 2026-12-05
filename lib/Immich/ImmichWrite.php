<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCP\AppFramework\Utility\ITimeFactory;

/**
 * Sends one block of the write plan's changes to Immich and stores what it wrote and the ratings kept from Immich (IMMICH-004.19 to .21, .29, .38, .39).
 * @psalm-type WriteResult = array{assetId: string, state: 'written'}|array{assetId: string, state: 'failed', error: string}
 */
final class ImmichWrite {
	/** The seconds a request sends calls, so it ends before PHP's time limit. */
	private const int TIME_BUDGET_SECONDS = 20;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichDecisionStore $store,
		private ITimeFactory $time,
		private WriteCounter $stats,
		private OriginalsGuard $originals,
	) {
	}

	/**
	 * Trashes, restores and updates the assets, and answers each one's result in the asked order; the time budget gone, the assets left fail as busy.
	 * @return array{results: list<WriteResult>}
	 * @throws OriginalsProtectedException for a block with a trash while the admin protects the originals; Immich gets no call
	 */
	public function write(Connection $connection, mixed $assets): array {
		$changes = $this->changes($assets);
		if (array_filter($changes, static fn (AssetChange $change): bool => $change->trash) !== []) {
			$this->originals->refuse();
		}
		$decisions = $this->store->find($connection->user, $connection->id, array_keys($changes));
		$deadline = $this->time->getTime() + self::TIME_BUDGET_SECONDS;
		$progress = new WriteProgress();
		foreach ($changes as $id => $change) {
			$decision = $decisions[$id] ?? null;
			if ($decision === null) {
				$progress->fail($id, ImmichError::UnknownAsset);
			} elseif (($change->trash && $decision->flag !== Flag::Rejected) || $change->contradicts($decision->flag, $decision->rating)) {
				$progress->fail($id, ImmichError::Request);
			}
		}
		$settlement = new WriteSettlement($connection, $this->store, $this->time, $this->stats, $changes, $decisions);
		foreach ($changes as $id => $change) {
			if (!$progress->hasFailed($id)) {
				$settlement->expect($id, (int)$change->trash + (int)$change->restore + (int)($change->fields !== []));
			}
		}
		/**
		 * @param non-empty-list<string> $ids
		 * @param callable(): void $call
		 */
		$attempt = function (array $ids, callable $call) use ($progress, $settlement, $deadline): bool {
			if ($this->time->getTime() >= $deadline) {
				$progress->halt(ImmichError::Busy);
			}
			$went = $progress->call($ids, $call);
			if ($went) {
				$settlement->done($ids);
			}
			return $went;
		};
		$this->inBulk($progress, $attempt, $this->pending($changes, $progress, static fn (AssetChange $change): bool => $change->trash),
			fn (array $ids) => $this->client->trash($connection, $ids));
		$this->inBulk($progress, $attempt, $this->pending($changes, $progress, static fn (AssetChange $change): bool => $change->restore),
			fn (array $ids) => $this->client->restore($connection, $ids));
		foreach ($this->pending($changes, $progress, static fn (AssetChange $change): bool => $change->fields !== []) as $id) {
			/** @var non-empty-array<string, bool|int|string|null> $fields the filter keeps only changes with fields */
			$fields = $changes[$id]->fields;
			$attempt([$id], fn () => $this->client->update($connection, $id, $fields));
		}
		$results = [];
		foreach (array_keys($changes) as $id) {
			$error = $progress->error($id);
			$results[] = $error === null ? ['assetId' => $id, 'state' => 'written'] : ['assetId' => $id, 'state' => 'failed', 'error' => $error->value];
		}
		return ['results' => $results];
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
	 * @param callable(non-empty-list<string>, callable(): void): bool $attempt
	 * @param list<string> $ids
	 * @param callable(non-empty-list<string>): void $call
	 */
	private function inBulk(WriteProgress $progress, callable $attempt, array $ids, callable $call): void {
		if ($ids === [] || $attempt($ids, static fn () => $call($ids))
			|| count($ids) === 1 || $progress->error($ids[0]) !== ImmichError::UnknownAsset) {
			return;
		}
		foreach ($ids as $id) {
			$attempt([$id], static fn () => $call([$id]));
		}
	}
}
