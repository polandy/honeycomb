<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichDecisionStore;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichException;
use Psr\Log\LoggerInterface;

/**
 * Takes pictures the removal moved to Immich's trash back out, whole; the copies in Nextcloud stay (IMMICH-009.22, .23).
 * @psalm-type RestoreResult = array{assetId: string, state: 'restored'}|array{assetId: string, state: 'removed', reason: string}
 */
final class ImmichRestore {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private CopyRecordStore $records,
		private ImmichDecisionStore $assets,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Restores the asked assets' pictures and answers each asked asset; one whose picture is not marked removed is in Immich already and gets no call.
	 * @return array{results: list<RestoreResult>}
	 * @throws InvalidRequestException for a malformed request
	 */
	public function restore(Connection $connection, mixed $assetIds): array {
		$ids = ImmichCopyFacts::idsFromRequest($assetIds);
		$asked = $this->records->find($connection->user, $connection->id, $ids);
		$pictureIds = array_values(array_unique(array_map(static fn (CopyRecord $record): string => $record->pictureId, $asked)));
		$pictures = [];
		foreach ($pictureIds === [] ? [] : $this->records->ofPictures($connection->user, $connection->id, $pictureIds) as $record) {
			if ($record->removedAt !== null) {
				$pictures[$record->pictureId][] = $record;
			}
		}
		$failed = $this->send($connection, $pictures);
		return ['results' => array_map(static function (string $id) use ($asked, $failed): array {
			$reason = isset($asked[$id]) ? $failed[$asked[$id]->pictureId] ?? null : RemovalReason::NotCopied;
			return $reason === null ? ['assetId' => $id, 'state' => 'restored'] : ['assetId' => $id, 'state' => 'removed', 'reason' => $reason->value];
		}, $ids)];
	}

	/**
	 * One restore call for every picture; an unknown asset repeats it per picture.
	 * @param array<string, non-empty-list<CopyRecord>> $pictures by picture id
	 * @return array<string, RemovalReason> why a picture stays in the trash, by picture id
	 */
	private function send(Connection $connection, array $pictures): array {
		if ($pictures === []) {
			return [];
		}
		$error = $this->call($connection, array_merge(...array_values($pictures)));
		if ($error === ImmichError::UnknownAsset && count($pictures) > 1) {
			$failed = [];
			foreach ($pictures as $id => $members) {
				$failed += $this->send($connection, [$id => $members]);
			}
			return $failed;
		}
		return $error === null ? [] : array_fill_keys(array_keys($pictures), RemovalReason::ofImmich($error));
	}

	/**
	 * Restores the members, a motion part through its still, and marks them as in Immich again once it took them; the error, or null.
	 * @param list<CopyRecord> $members
	 */
	private function call(Connection $connection, array $members): ?ImmichError {
		$ids = array_values(array_map(static fn (CopyRecord $record): string => $record->assetId, array_filter($members, static fn (CopyRecord $record): bool => !$record->motion)));
		try {
			if ($ids !== []) {
				$this->client->restore($connection, $ids);
			}
		} catch (ImmichException $failed) {
			$this->logger->warning('Immich did not restore the moved assets: {error}', ['error' => $failed->error->value, 'assets' => implode(',', $ids)]);
			return $failed->error;
		}
		$this->records->markRestored($connection->user, $connection->id, array_map(static fn (CopyRecord $record): string => $record->assetId, $members));
		$this->assets->markHidden($connection->user, $connection->id, array_fill_keys($ids, false));
		return null;
	}
}
