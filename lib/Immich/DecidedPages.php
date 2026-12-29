<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/**
 * A page Immich cannot make: under a decision filter no undecided picture passes, or of classified kinds; honeycomb's rows, read back from Immich (IMMICH-002.22, IMMICH-006.7, ADR 0044).
 * @psalm-import-type Entry from AssetEntries
 */
final class DecidedPages {
	/** Between the capture time and the asset id of the key in the cursor. */
	private const string KEY_SEPARATOR = ':';
	/** A capture time in seconds, before 1970 for a digitised old photo. */
	private const string SECONDS = '/^-?\d+$/D';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichSearchFilter $filter,
		private ListingCursors $cursors,
		private AssetEntries $entries,
		private ImmichDecisionStore $store,
		private ClassificationStore $classified,
	) {
	}

	/**
	 * The rows after the cursor's key; a deleted asset is left out and a trashed or archived one keeps its row; no row is deleted here (IMMICH-003.12).
	 * @param ?string $key the opened cursor's key, null on the first page
	 * @return array{entries: list<Entry>, nextCursor: ?string, previousCursor: null}
	 */
	public function page(Connection $connection, ListingFilters $filters, ?string $key, int $receivedBefore, int $size): array {
		$after = $key === null ? null : $this->after($key);
		if ($filters->admitsUndecided()) {
			$taken = $this->classified->page($connection->user, $connection->id, $filters, $after, $size + 1);
			$decisions = $taken === [] ? [] : $this->store->find($connection->user, $connection->id, array_keys($taken));
		} else {
			$rows = $this->store->page($connection->user, $connection->id, $filters, $after, $size + 1);
			$decisions = array_column($rows, null, 'assetId');
			$taken = array_column($rows, 'takenAt', 'assetId');
		}
		$more = count($taken) > $size;
		$taken = array_slice($taken, 0, $size);
		if ($taken === []) {
			return ['entries' => [], 'nextCursor' => null, 'previousCursor' => null];
		}
		$assetIds = array_keys($taken);
		$answered = $this->client->search($connection, ['filter' => $this->filter->byIds($assetIds), 'size' => count($assetIds), 'withExif' => true, 'withStacked' => true])['items'];
		// Only the asked assets, so an answer beyond the filter cannot add entries without a row.
		$items = array_values(array_filter($answered, static function (mixed $item) use ($taken): bool {
			/** @var mixed $id */
			$id = is_array($item) ? ($item['id'] ?? null) : null;
			return is_string($id) && isset($taken[$id]);
		}));
		$found = array_values(array_filter(array_map(static fn (mixed $item): mixed => is_array($item) ? ($item['id'] ?? null) : null, $items), is_string(...)));
		$this->store->markHidden($connection->user, $connection->id, array_fill_keys($found, false));
		$this->markHeldHidden($connection, array_values(array_diff($assetIds, $found)));
		if ($filters->albumId !== null && $found !== []) {
			$items = $this->inAlbum($connection, $filters->albumId, $found, $items);
		}
		$entries = $this->entries->of($items, $decisions, $connection, $filters->classified);
		$order = array_flip($assetIds);
		usort($entries, static fn (array $a, array $b): int => $order[$a['assetId']] <=> $order[$b['assetId']]);
		$last = $assetIds[count($assetIds) - 1];
		$next = $more ? $this->cursors->issue($connection->id, $filters, $taken[$last] . self::KEY_SEPARATOR . $last, $receivedBefore) : null;
		return ['entries' => $entries, 'nextCursor' => $next, 'previousCursor' => null];
	}

	/**
	 * Marks those of the assets the visible set did not return that Immich still holds as hidden; the sweep deletes the rows of the others (IMMICH-003.12).
	 * @param list<string> $missing assets the upload library's visible set did not return
	 */
	private function markHeldHidden(Connection $connection, array $missing): void {
		if ($missing === []) {
			return;
		}
		$held = $this->client->search($connection, ['filter' => $this->filter->heldByIds($missing), 'size' => count($missing)])['items'];
		$heldIds = array_map(static fn (mixed $item): mixed => is_array($item) ? ($item['id'] ?? null) : null, $held);
		$hidden = array_values(array_intersect($missing, $heldIds));
		if ($hidden !== []) {
			$this->store->markHidden($connection->user, $connection->id, array_fill_keys($hidden, true));
		}
	}

	/**
	 * Those of the items that are in the album; an asset outside it is left out, never marked hidden (IMMICH-005.27).
	 * @param non-empty-list<string> $found
	 * @param list<mixed> $items
	 * @return list<mixed>
	 */
	private function inAlbum(Connection $connection, string $albumId, array $found, array $items): array {
		$members = $this->client->search($connection, ['filter' => $this->filter->inAlbum($found, $albumId), 'size' => count($found)])['items'];
		$memberIds = array_map(static fn (mixed $item): mixed => is_array($item) ? ($item['id'] ?? null) : null, $members);
		return array_values(array_filter($items, static fn (mixed $item): bool => is_array($item) && in_array($item['id'] ?? null, $memberIds, true)));
	}

	/** @return array{takenAt: int, assetId: string} */
	private function after(string $key): array {
		$parts = explode(self::KEY_SEPARATOR, $key);
		if (count($parts) !== 2 || preg_match(self::SECONDS, $parts[0]) !== 1 || preg_match(AssetDecision::ASSET_ID, $parts[1]) !== 1) {
			throw new ImmichException(ImmichError::Request);
		}
		return ['takenAt' => (int)$parts[0], 'assetId' => $parts[1]];
	}
}
