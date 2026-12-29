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
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Moves pictures whose copy in Nextcloud is verified to Immich's trash, each rechecked right before, a pair whole or not at all (IMMICH-009, ADR 0103).
 * @psalm-type RemovalResult = array{assetId: string, state: 'removed'}|array{assetId: string, state: 'kept', reason: string}
 */
final class ImmichRemoval {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichCopyFacts $facts,
		private CopyRecordStore $records,
		private ImmichDecisionStore $assets,
		private UserFolderResolver $folders,
		private OriginalsGuard $originals,
		private ITimeFactory $time,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Removes the asked assets' pictures from Immich and answers each asset, the asked first, then the partners they took along.
	 * @return array{results: list<RemovalResult>}
	 * @throws InvalidRequestException for a malformed request
	 * @throws OriginalsProtectedException while the admin protects the originals; Immich gets no call
	 */
	public function remove(IUser $user, Connection $connection, mixed $assetIds): array {
		$ids = ImmichCopyFacts::idsFromRequest($assetIds);
		$this->originals->refuse();
		$asked = $this->records->find($connection->user, $connection->id, $ids);
		/** @var array<string, RemovalReason|true> $results true for removed */
		$results = [];
		foreach ($ids as $id) {
			if (!isset($asked[$id])) {
				$results[$id] = RemovalReason::NotCopied;
			}
		}
		$pictureIds = array_values(array_unique(array_map(static fn (CopyRecord $record): string => $record->pictureId, $asked)));
		$userFolder = $this->folders->userFolder($user);
		/** @var array<string, list<CopyRecord>> $send */
		$send = [];
		foreach ($this->pictures($connection, $pictureIds) as $members) {
			$outcome = self::allRemoved($members) ? true : $this->recheck($userFolder, $members);
			if ($outcome === null) {
				$send[$members[0]->pictureId] = $members;
				continue;
			}
			foreach ($members as $member) {
				$results[$member->assetId] = $outcome;
			}
		}
		foreach ($this->heldBack($connection, $send) as $pictureId => $reason) {
			foreach ($send[$pictureId] as $member) {
				$results[$member->assetId] = $reason;
			}
			unset($send[$pictureId]);
		}
		foreach ($this->trash($connection, $send) as $id => $outcome) {
			$results[$id] = $outcome;
		}
		return ['results' => self::ordered($ids, $results)];
	}

	/**
	 * The records of each picture, grouped by picture.
	 * @param list<string> $pictureIds
	 * @return list<non-empty-list<CopyRecord>>
	 */
	private function pictures(Connection $connection, array $pictureIds): array {
		if ($pictureIds === []) {
			return [];
		}
		$grouped = [];
		foreach ($this->records->ofPictures($connection->user, $connection->id, $pictureIds) as $record) {
			$grouped[$record->pictureId][] = $record;
		}
		return array_values($grouped);
	}

	/** @param non-empty-list<CopyRecord> $members */
	private static function allRemoved(array $members): bool {
		return array_filter($members, static fn (CopyRecord $record): bool => $record->removedAt === null) === [];
	}

	/**
	 * Why the picture stays in Immich, or null when every member's copy still holds: a record for each member, its file by id with the recorded size, and the recorded SHA-1 when the etag moved (IMMICH-009.8, .9).
	 * @param non-empty-list<CopyRecord> $members
	 */
	private function recheck(Folder $userFolder, array $members): ?RemovalReason {
		$isAwaiting = array_filter($members, static fn (CopyRecord $record): bool => $record->awaitsSidecar()) !== [];
		if ($isAwaiting || count($members) !== $members[0]->members) {
			return RemovalReason::NotCopied;
		}
		foreach ($members as $record) {
			try {
				$file = $userFolder->getFirstNodeById($record->fileId);
			} catch (NotFoundException) {
				$file = null;
			}
			if (!$file instanceof File) {
				return RemovalReason::Missing;
			}
			if ($file->getSize() !== $record->size
				|| ($file->getEtag() !== $record->etag && base64_encode($file->hash('sha1', true)) !== $record->checksum)) {
				return RemovalReason::Changed;
			}
		}
		return null;
	}

	/**
	 * Why Immich's own answer keeps a picture, by picture id: a still it no longer shows, or a motion part without a record, which older copies did not count (IMMICH-009.8).
	 * @param array<string, list<CopyRecord>> $send by picture id
	 * @return array<string, RemovalReason>
	 */
	private function heldBack(Connection $connection, array $send): array {
		$stills = array_values(array_map(static fn (CopyRecord $record): string => $record->assetId, array_filter(array_merge(...array_values($send)), static fn (CopyRecord $record): bool => !$record->motion)));
		if ($stills === []) {
			return [];
		}
		try {
			$facts = $this->facts->held($connection, $stills);
		} catch (ImmichException $failed) {
			$this->logger->warning('Immich did not name the motion parts: {error}', ['error' => $failed->error->value, 'assets' => implode(',', $stills)]);
			// A refused read must not be worded as the missing delete scope.
			return array_fill_keys(array_keys($send), $failed->error === ImmichError::Scope ? RemovalReason::Failed : RemovalReason::ofImmich($failed->error));
		}
		$kept = [];
		foreach ($send as $pictureId => $members) {
			$recorded = array_map(static fn (CopyRecord $record): string => $record->assetId, $members);
			foreach ($members as $record) {
				if ($record->motion) {
					continue;
				}
				$still = $facts[$record->assetId] ?? null;
				if ($still === null) {
					$kept[$pictureId] = RemovalReason::Gone;
				} elseif ($still->motionId !== null && !in_array($still->motionId, $recorded, true)) {
					$kept[$pictureId] = RemovalReason::NotCopied;
				}
			}
		}
		return $kept;
	}

	/**
	 * One trash call for every picture that passed, `force` false and no motion part; an unknown asset repeats it per picture (IMMICH-009.11, .12).
	 * @param array<string, list<CopyRecord>> $send by picture id
	 * @return array<string, RemovalReason|true> by asset id
	 */
	private function trash(Connection $connection, array $send): array {
		if ($send === []) {
			return [];
		}
		$error = $this->call($connection, array_merge(...array_values($send)));
		if ($error === ImmichError::UnknownAsset && count($send) > 1) {
			$outcomes = [];
			foreach ($send as $members) {
				$outcomes += $this->settle($members, $this->call($connection, $members));
			}
			return $outcomes;
		}
		return $this->settle(array_merge(...array_values($send)), $error);
	}

	/**
	 * Sends the members' trash call and marks them removed, and hidden from the counts, once Immich took it; the error, or null.
	 * @param list<CopyRecord> $members
	 */
	private function call(Connection $connection, array $members): ?ImmichError {
		$ids = array_values(array_map(static fn (CopyRecord $record): string => $record->assetId, array_filter($members, static fn (CopyRecord $record): bool => !$record->motion)));
		try {
			if ($ids !== []) {
				$this->client->trash($connection, $ids);
			}
		} catch (ImmichException $failed) {
			$this->logger->warning('Immich did not trash the copied assets: {error}', ['error' => $failed->error->value, 'assets' => implode(',', $ids)]);
			return $failed->error;
		}
		$this->records->markRemoved($connection->user, $connection->id, array_map(static fn (CopyRecord $record): string => $record->assetId, $members), $this->time->getTime());
		$this->assets->markHidden($connection->user, $connection->id, array_fill_keys($ids, true));
		return null;
	}

	/**
	 * Each member's outcome of its call.
	 * @param list<CopyRecord> $members
	 * @return array<string, RemovalReason|true>
	 */
	private function settle(array $members, ?ImmichError $error): array {
		$outcome = $error === null ? true : RemovalReason::ofImmich($error);
		$outcomes = [];
		foreach ($members as $record) {
			$outcomes[$record->assetId] = $outcome;
		}
		return $outcomes;
	}

	/**
	 * The results, the asked assets first in their order, then their partners.
	 * @param list<string> $ids
	 * @param array<string, RemovalReason|true> $results
	 * @return list<RemovalResult>
	 */
	private static function ordered(array $ids, array $results): array {
		$order = array_values(array_unique([...$ids, ...array_map(strval(...), array_keys($results))]));
		return array_map(static fn (string $id): array => $results[$id] === true
			? ['assetId' => $id, 'state' => 'removed']
			: ['assetId' => $id, 'state' => 'kept', 'reason' => $results[$id]->value], $order);
	}
}
