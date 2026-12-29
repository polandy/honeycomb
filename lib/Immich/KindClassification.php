<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

use OCA\Honeycomb\Service\Support\RetryOnConflict;
use OCP\AppFramework\Utility\ITimeFactory;

/** Classifies a connection's uploads in passes over Immich's search: the first over the whole library, later ones over what changed; it only reads Immich (IMMICH-006, ADR 0077). */
final class KindClassification {
	/** The most assets one of Immich's search pages holds. */
	public const int PAGE = 1000;
	/** One run reads at most this many pages, so a library of 100000 assets takes six runs. */
	public const int PAGES_PER_RUN = 20;
	/** A run reads no further page after this many seconds. */
	public const int RUN_SECONDS = 120;
	/** A later pass asks for changes from this long before the last one's start, for clocks that differ. */
	private const int OVERLAP_SECONDS = 300;
	/** A pass is due this much before its interval is over, as the hourly job never comes to the second. */
	private const int SLACK_SECONDS = 1800;
	private const int HOUR = 3600;
	/** A run holds its connection this long at most, longer than its last page can take; a killed one lets go by it. */
	private const int LEASE_SECONDS = 900;
	/** The whole library is read again for a disagreement at most once in this time. */
	private const int RECHECK_SECONDS = 86_400;
	/** Oldest first; each page starts at the capture time the last one reached, so an asset leaving Immich during the pass shifts none. */
	private const array ORDER = ['field' => 'fileCreatedAt', 'direction' => 'asc'];
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichSearchFilter $filter,
		private KindClassifier $classifier,
		private ClassificationStore $store,
		private ClassificationStates $states,
		private ITimeFactory $time,
	) {
	}

	/** Whether a pass is open or the connection's interval since the last one is over, and no run is at work on it. */
	public function isDue(Connection $connection): bool {
		if ($this->states->leasedUntil($connection) > $this->time->getTime()) {
			return false;
		}
		$state = $this->stateOf($connection);
		return $state->openPass !== null || $state->finishedPass === null
			|| $this->time->getTime() - $state->finishedPass >= $connection->classifyEveryHours * self::HOUR - self::SLACK_SECONDS;
	}

	/**
	 * Goes on with the open pass or opens one, for one bounded run; does nothing while another run is at work on the connection.
	 * @return bool whether pages are left for another run
	 * @throws ImmichException when Immich fails; the pass goes on from the capture time it reached
	 */
	public function run(Connection $connection): bool {
		$started = $this->time->getTime();
		if ($this->states->leasedUntil($connection) > $started) {
			return false;
		}
		$this->states->lease($connection, $started + self::LEASE_SECONDS);
		try {
			return $this->pages($connection, $started);
		} finally {
			$this->states->lease($connection, 0);
		}
	}

	private function pages(Connection $connection, int $started): bool {
		$state = $this->stateOf($connection);
		if ($state->openPass === null && $state->finishedPass === null) {
			// A first pass takes over an earlier user's assets, so their state no longer says what the table holds.
			$this->states->forget($connection);
		}
		if ($state->openPass === null) {
			$state = $state->opened($started, $state->finishedPass === null || $state->recheck ? null : $state->finishedPass - self::OVERLAP_SECONDS);
		}
		for ($page = 0; $page < self::PAGES_PER_RUN; $page++) {
			if ($this->time->getTime() - $started > self::RUN_SECONDS) {
				return true;
			}
			$next = $this->page($connection, $state);
			if ($next === null) {
				$this->finish($connection, $state);
				return false;
			}
			$state = $next;
			$this->states->put($connection, $state);
		}
		return true;
	}

	/** Classifies and stores the open pass's next page and answers the state after it, null after the last. */
	private function page(Connection $connection, ClassificationState $state): ?ClassificationState {
		$pass = (int)$state->openPass;
		$body = ['filter' => $this->filter->changedUploads($pass, $state->since, $state->from), 'orderBy' => self::ORDER, 'size' => self::PAGE, 'withExif' => true, 'withStacked' => true];
		if ($state->cursor !== null) {
			$body['cursor'] = $state->cursor;
		}
		try {
			$page = $this->client->search($connection, $body);
			$assets = array_map(function (mixed $item): ClassifiedAsset {
				$facets = AssetFacets::of($item);
				return ClassifiedAsset::of($facets, $this->classifier->ruleFor($facets));
			}, $page['items']);
		} catch (ImmichException $failure) {
			$this->states->put($connection, $state->withoutCursor());
			throw $failure;
		}
		// A decision saved meanwhile hits the same unique key.
		RetryOnConflict::run(fn () => $this->store->record($connection->user, $connection->id, $assets, $pass));
		return $page['nextCursor'] === null || $assets === [] ? null : $state->after($assets[count($assets) - 1]->takenAt, $page['nextCursor']);
	}

	/** Forgets what a full pass did not see and compares the table with Immich's own count, as Immich tells no deletion. */
	private function finish(Connection $connection, ClassificationState $state): void {
		$pass = (int)$state->openPass;
		if ($state->since === null) {
			$this->store->forgetUnseen($connection->user, $connection->id, $pass);
		}
		$assets = $this->store->count($connection->user, $connection->id);
		$fullPass = $state->since === null ? $pass : $state->fullPass ?? 0;
		$recheck = $this->time->getTime() - $fullPass >= self::RECHECK_SECONDS && $this->uploads($connection, $pass) !== $assets;
		$this->states->put($connection, $state->finished($assets, $recheck));
	}

	/** Immich's count of the uploads up to the pass, null when it does not answer or the key may not ask. */
	private function uploads(Connection $connection, int $pass): ?int {
		try {
			return $this->client->statistics($connection, $this->filter->changedUploads($pass));
		} catch (ImmichException) {
			// ImmichClient has logged it; reading the library again is the safe answer to not knowing.
			return null;
		}
	}

	/** The stored state; one that has read assets the table no longer holds, after a changed connection or a clean-up, starts over. */
	private function stateOf(Connection $connection): ClassificationState {
		$state = $this->states->get($connection);
		$swept = $state->assets > 0 && $this->store->count($connection->user, $connection->id) === 0;
		return $swept || ($state->from !== null && !$this->store->holds($connection->id)) ? new ClassificationState() : $state;
	}
}
