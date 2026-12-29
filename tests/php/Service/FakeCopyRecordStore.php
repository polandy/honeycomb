<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;

/** The copy records in memory, keyed `user/connection/asset`. */
final class FakeCopyRecordStore implements CopyRecordStore {
	/** @var array<string, CopyRecord> */
	public array $rows = [];
	/** @var list<list<string>> the asset ids of each markRemoved call, in order */
	public array $marked = [];

	#[\Override]
	public function put(string $userId, string $connectionId, array $records, int $at): void {
		foreach ($records as $record) {
			$this->rows["$userId/$connectionId/{$record->assetId}"] = new CopyRecord($record->assetId, $record->pictureId, $record->members, $record->fileId, $record->size, $record->checksum, $record->etag, $record->motion);
		}
	}

	#[\Override]
	public function find(string $userId, string $connectionId, array $assetIds): array {
		$found = [];
		foreach ($assetIds as $id) {
			if (isset($this->rows["$userId/$connectionId/$id"])) {
				$found[$id] = $this->rows["$userId/$connectionId/$id"];
			}
		}
		return $found;
	}

	#[\Override]
	public function ofPictures(string $userId, string $connectionId, array $pictureIds): array {
		$found = array_values(array_filter($this->rows, static fn (CopyRecord $record, string $key): bool => str_starts_with($key, "$userId/$connectionId/") && in_array($record->pictureId, $pictureIds, true), ARRAY_FILTER_USE_BOTH));
		usort($found, static fn (CopyRecord $a, CopyRecord $b): int => $a->assetId <=> $b->assetId);
		return $found;
	}

	#[\Override]
	public function markRemoved(string $userId, string $connectionId, array $assetIds, int $at): void {
		$this->marked[] = $assetIds;
		foreach ($assetIds as $id) {
			$record = $this->rows["$userId/$connectionId/$id"] ?? null;
			if ($record !== null) {
				$this->rows["$userId/$connectionId/$id"] = new CopyRecord($record->assetId, $record->pictureId, $record->members, $record->fileId, $record->size, $record->checksum, $record->etag, $record->motion, $at);
			}
		}
	}

	#[\Override]
	public function markRestored(string $userId, string $connectionId, array $assetIds): void {
		foreach ($assetIds as $id) {
			$record = $this->rows["$userId/$connectionId/$id"] ?? null;
			if ($record !== null) {
				$this->rows["$userId/$connectionId/$id"] = new CopyRecord($record->assetId, $record->pictureId, $record->members, $record->fileId, $record->size, $record->checksum, $record->etag, $record->motion);
			}
		}
	}

	#[\Override]
	public function forget(string $userId, string $connectionId, array $assetIds): void {
		foreach ($assetIds as $id) {
			unset($this->rows["$userId/$connectionId/$id"]);
		}
	}

	#[\Override]
	public function keepOnly(array $kept): int {
		$before = count($this->rows);
		$this->rows = array_filter($this->rows, static function (string $key) use ($kept): bool {
			[$user, $connection] = explode('/', $key);
			return in_array([$connection, $user], $kept, true);
		}, ARRAY_FILTER_USE_KEY);
		return $before - count($this->rows);
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->rows = array_filter($this->rows, static fn (string $key): bool => !str_starts_with($key, "$userId/"), ARRAY_FILTER_USE_KEY);
	}
}
