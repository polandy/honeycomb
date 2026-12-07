<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\Flag;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\ICache;
use OCP\ICacheFactory;

/**
 * The toolbar's, flag chips' and filter options' numbers: Immich's statistics with the decision table's groups (IMMICH-002.13, ADR 0044).
 * @psalm-import-type DecisionGroup from ImmichDecisionStore
 * @psalm-type Counts = array{total: int, undecided: int, decided: int, matching: int, flags: array<string, int>, ratings: object, colourLabels: object, devices: list<array{model: ?string, count: int}>, kinds: array<string, int>, periods: list<int>}
 */
final class ImmichCounts {
	/** More time options than the toolbar offers is a bad request. */
	public const int MAX_PERIODS = 50;
	private const array PERIOD_KEYS = ['takenAfter', 'takenBefore'];
	private const int MAX_RATING = 5;
	/** Seconds Immich's numbers are kept per user, connection and filter (IMMICH-002.40). */
	private const int CACHE_SECONDS = 5;
	private const string CACHE_PREFIX = 'honeycomb-immich-counts';
	/** The most assets one of Immich's search pages holds. */
	private const int MEMBERS_PAGE = 1000;

	private ICache $cache;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichSearchFilter $filter,
		private ImmichDecisionStore $store,
		private ITimeFactory $time,
		ICacheFactory $caches,
	) {
		$this->cache = $caches->createLocal(self::CACHE_PREFIX);
	}

	/**
	 * The numbers for the filters; each facet counts under the filters of the other groups (IMMICH-002.14).
	 * @param array<array-key, mixed> $filters
	 * @param array<array-key, mixed> $periods each `{takenAfter, takenBefore}`
	 * @param mixed $albumId the album counted, null for the library (ADR 0077)
	 * @return Counts
	 */
	public function of(Connection $connection, array $filters, array $periods, mixed $albumId = null): array {
		$checked = new ListingFilters($filters, $albumId);
		$this->checkPeriods($periods);
		if ($checked->albumId !== null) {
			$this->client->requireAlbum($connection, $checked->albumId);
		}
		$now = $this->time->getTime();
		$total = $this->total($connection, $checked, $now);
		$groups = $checked->albumId === null ? $this->store->groups($connection->user, $connection->id, $checked) : $this->albumGroups($connection, $checked, $now);
		$flags = [Flag::Picked->value => 0, Flag::Rejected->value => 0];
		$ratings = array_fill(0, self::MAX_RATING + 1, 0);
		$labels = [];
		$rows = 0;
		$matching = 0;
		foreach ($groups as $group) {
			$rows += $group['count'];
			if ($group['flag'] !== Flag::Unflagged) {
				$flags[$group['flag']->value] += $group['count'];
			}
			$ratings[$group['rating']] += $group['count'];
			if ($group['colourLabel'] !== null) {
				$labels[$group['colourLabel']->value] = ($labels[$group['colourLabel']->value] ?? 0) + $group['count'];
			}
			$matching += $checked->admits($group['flag'], $group['rating'], $group['colourLabel']) ? $group['count'] : 0;
		}
		$unflagged = max(0, $total - $flags[Flag::Picked->value] - $flags[Flag::Rejected->value]);
		$ratings[0] = max(0, $total - array_sum(array_slice($ratings, 1)));
		return [
			'total' => $total,
			'undecided' => $unflagged,
			'decided' => $total - $unflagged,
			'matching' => $matching + ($checked->admitsUndecided() ? max(0, $total - $rows) : 0),
			'flags' => [...$flags, Flag::Unflagged->value => $unflagged],
			'ratings' => (object)$ratings,
			'colourLabels' => (object)$labels,
			'devices' => $this->devices($connection, $checked, $now),
			'kinds' => $this->kinds($connection, $checked, $now),
			'periods' => array_map(fn (array $period): int => $this->total($connection, $checked->with($period), $now), $periods),
		];
	}

	/**
	 * An album's assets, picked, rejected and undecided ones under the default filters and its newest capture time, counted per request (IMMICH-005.8 to .10).
	 * @return array{assetCount: int, picked: int, rejected: int, undecided: int, newestAt: ?int}
	 */
	public function summary(Connection $connection, mixed $albumId): array {
		$filters = new ListingFilters([], $albumId);
		if ($filters->albumId === null) {
			throw new ImmichException(ImmichError::Request);
		}
		$this->client->requireAlbum($connection, $filters->albumId);
		$members = $this->members($connection, $filters, $this->time->getTime());
		$flags = [Flag::Picked->value => 0, Flag::Rejected->value => 0];
		$decisions = $members === [] ? [] : $this->store->find($connection->user, $connection->id, array_map(strval(...), array_keys($members)));
		foreach ($decisions as $decision) {
			if ($decision->flag !== Flag::Unflagged) {
				$flags[$decision->flag->value]++;
			}
		}
		$times = array_filter($members, is_int(...));
		return [
			'assetCount' => count($members),
			'picked' => $flags[Flag::Picked->value],
			'rejected' => $flags[Flag::Rejected->value],
			'undecided' => count($members) - $flags[Flag::Picked->value] - $flags[Flag::Rejected->value],
			'newestAt' => $times === [] ? null : max($times),
		];
	}

	/**
	 * The named models with uploads, the chosen ones and *No camera data*, each under the time and kind filters (IMMICH-002.24).
	 * @return list<array{model: ?string, count: int}>
	 */
	private function devices(Connection $connection, ListingFilters $filters, int $now): array {
		$options = array_values(array_unique([...$this->cached($connection, 'models', [], fn (): array => $this->client->cameraModels($connection)), ...array_filter($filters->devices, is_string(...))]));
		$devices = [];
		foreach ([...$options, null] as $model) {
			$count = $this->total($connection, $filters->with(['devices' => [$model]]), $now);
			if ($count > 0 || $model === null || in_array($model, $filters->devices, true)) {
				$devices[] = ['model' => $model, 'count' => $count];
			}
		}
		return $devices;
	}

	/**
	 * The decisions on the album's assets under the time, device and kind filters, one group each; the table knows no albums (IMMICH-005.23).
	 * @return list<array{flag: Flag, rating: int, colourLabel: ?ColourLabel, count: int}>
	 */
	private function albumGroups(Connection $connection, ListingFilters $filters, int $now): array {
		$members = array_map(strval(...), array_keys($this->members($connection, $filters, $now)));
		$decisions = $members === [] ? [] : $this->store->find($connection->user, $connection->id, $members);
		return array_map(static fn (AssetDecision $decision): array => ['flag' => $decision->flag, 'rating' => $decision->rating, 'colourLabel' => $decision->colourLabel, 'count' => 1], array_values($decisions));
	}

	/**
	 * The album's assets under the filters, each id with its capture time in seconds, from Immich's search pages.
	 * @return array<string, ?int>
	 */
	private function members(Connection $connection, ListingFilters $filters, int $now): array {
		$body = ['filter' => $this->filter->of($filters, $now), 'size' => self::MEMBERS_PAGE];
		$members = [];
		do {
			$page = $this->client->search($connection, $body);
			/** @var mixed $item */
			foreach ($page['items'] as $item) {
				/** @var mixed $id */
				$id = is_array($item) ? $item['id'] ?? null : null;
				/** @var mixed $taken */
				$taken = is_array($item) ? $item['fileCreatedAt'] ?? null : null;
				$seconds = is_string($taken) ? strtotime($taken) : false;
				if (is_string($id)) {
					$members[$id] = $seconds === false ? null : $seconds;
				}
			}
			$body['cursor'] = $page['nextCursor'];
		} while ($page['nextCursor'] !== null);
		return $members;
	}

	/** @return array<string, int> */
	private function kinds(Connection $connection, ListingFilters $filters, int $now): array {
		$kinds = [];
		foreach (AssetKind::cases() as $kind) {
			$kinds[$kind->value] = $this->total($connection, $filters->with(['kinds' => [$kind->value]]), $now);
		}
		return $kinds;
	}

	private function total(Connection $connection, ListingFilters $filters, int $now): int {
		$filter = $this->filter->of($filters, $now);
		return $this->cached($connection, 'total', $filter, fn (): int => $this->client->statistics($connection, $filter));
	}

	/**
	 * Immich's answer from the cache, else asked and kept for a few seconds; a failure is never kept.
	 * @template T of int|list<string>
	 * @param array<array-key, mixed> $request
	 * @param \Closure(): T $ask
	 * @return T
	 */
	private function cached(Connection $connection, string $what, array $request, \Closure $ask): int|array {
		$key = hash('sha256', json_encode([$connection->user, $connection->id, $what, $request], JSON_THROW_ON_ERROR));
		/** @var mixed $kept */
		$kept = $this->cache->get($key);
		if (is_int($kept) || is_array($kept)) {
			/** @var T $kept */
			return $kept;
		}
		$answer = $ask();
		$this->cache->set($key, $answer, self::CACHE_SECONDS);
		return $answer;
	}

	/**
	 * Checked before Immich is asked, so a malformed request costs no call (IMMICH-002.25).
	 * @param array<array-key, mixed> $periods
	 * @psalm-assert list<array{takenAfter: ?int, takenBefore: ?int}> $periods
	 */
	private function checkPeriods(array $periods): void {
		if (!array_is_list($periods) || count($periods) > self::MAX_PERIODS) {
			throw new ImmichException(ImmichError::Request);
		}
		foreach ($periods as $period) {
			if (!is_array($period) || count($period) !== count(self::PERIOD_KEYS) || array_diff(self::PERIOD_KEYS, array_keys($period)) !== []) {
				throw new ImmichException(ImmichError::Request);
			}
			// The time values are checked as the filters' own.
			new ListingFilters($period);
		}
	}
}
