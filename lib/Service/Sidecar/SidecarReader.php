<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Store\StorageTimes;
use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UnlockedRead;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/**
 * Hands the client the bytes of listed sidecars (ADR 0017).
 * @psalm-type Answer = array{result: SidecarResult, content?: string, etag?: string, size?: int|float, mtime?: int}
 * @psalm-type Lookup = array{fileId: int, result: SidecarResult, content?: string, etag?: string, size?: int|float, mtime?: int}
 */
final class SidecarReader {
	public function __construct(
		private UserPhotos $photos,
		private LoggerInterface $logger,
		private StorageFreshness $freshness,
		private UnlockedRead $unlocked,
		private StorageTimes $times,
	) {
	}

	/**
	 * Reads each sidecar and reports each, in the order sent.
	 * @param array<array-key, mixed> $fileIds
	 * @return list<Lookup>
	 * @throws InvalidRequestException for a malformed request; nothing is read
	 */
	public function lookup(IUser $user, array $fileIds): array {
		$fileIds = SidecarRequest::fileIds($fileIds);
		// Before the search, so a save in between shows as a changed time, never as new bytes under an old ETag.
		$times = $this->times->of($fileIds);
		$files = $this->photos->sidecarFiles($user, $fileIds);
		$userFolder = $this->photos->userFolder($user);
		$room = SidecarLimits::MAX_REQUEST_BYTES;
		$deferring = false;
		return array_map(/** @return Lookup */ function (int $fileId) use ($userFolder, $files, $times, &$room, &$deferring): array {
			$answer = match (true) {
				$deferring => ['result' => SidecarResult::Deferred],
				!isset($files[$fileId]) => ['result' => SidecarResult::NotFound],
				default => $this->readUnlocked($files[$fileId], $times[$fileId] ?? null, $room) ?? $this->read($userFolder, $fileId, $room),
			};
			$deferring = $answer['result'] === SidecarResult::Deferred;
			return ['fileId' => $fileId, ...$answer];
		}, $fileIds);
	}

	/**
	 * Reads one sidecar from its storage if it is the version the file cache holds and fits the `$room`, which it then uses up; null leaves it to `read`.
	 * @return Answer|null
	 */
	private function readUnlocked(File $file, ?int $storageMTime, int &$room): ?array {
		if (!$file->isReadable()) {
			return ['result' => SidecarResult::NotPermitted];
		}
		if ($storageMTime === null || $file->getSize() > min($room, SidecarLimits::MAX_BYTES)) {
			return null;
		}
		try {
			$bytes = $this->unlocked->bytes($file, $storageMTime);
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException $e) {
			return ['result' => $this->resultOf($e, $file->getId())];
		}
		return $bytes === null ? null : self::answer($bytes, $file->getEtag(), $file->getSize(), $file->getMTime(), $room);
	}

	/** @return Answer the bytes read, taken from the `$room` */
	private static function answer(string $bytes, string $etag, int|float $size, int $mtime, int &$room): array {
		$room -= strlen($bytes);
		return ['result' => SidecarResult::Read, 'content' => base64_encode($bytes), 'etag' => $etag, 'size' => $size, 'mtime' => $mtime];
	}

	/**
	 * Reads one sidecar under Nextcloud's lock, rescanned when it changed, if its bytes fit the `$room` left of the answer, which they then use up.
	 * @return Answer
	 */
	private function read(Folder $userFolder, int $fileId, int &$room): array {
		try {
			$node = $this->freshNode($userFolder, $fileId);
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException $e) {
			return ['result' => $this->resultOf($e, $fileId)];
		}
		if ($node === null) {
			return ['result' => SidecarResult::NotFound];
		}
		if (!$node->isReadable()) {
			return ['result' => SidecarResult::NotPermitted];
		}
		if ($node->getSize() > SidecarLimits::MAX_BYTES) {
			return ['result' => SidecarResult::TooLarge];
		}
		if ($node->getSize() > $room) {
			return ['result' => SidecarResult::Deferred];
		}
		try {
			[$etag, $size, $mtime] = [$node->getEtag(), $node->getSize(), $node->getMTime()];
			$bytes = $node->getContent();
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException $e) {
			return ['result' => $this->resultOf($e, $fileId)];
		}
		if (strlen($bytes) > SidecarLimits::MAX_BYTES) {
			return ['result' => SidecarResult::TooLarge];
		}
		if (strlen($bytes) > $room) {
			return ['result' => SidecarResult::Deferred];
		}
		return self::answer($bytes, $etag, $size, $mtime, $room);
	}

	/**
	 * The sidecar as its storage holds it: rescanned first when another program changed it behind the file cache, so its ETag matches the bytes read (XMP-002.16).
	 * @throws GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException
	 */
	private function freshNode(Folder $userFolder, int $fileId): ?File {
		$node = $this->photos->sidecar($userFolder, $fileId);
		if ($node === null || !$this->freshness->changedBehindCache($node)) {
			return $node;
		}
		$this->freshness->rescan($node);
		return $this->photos->sidecar($userFolder, $fileId);
	}

	private function resultOf(\Exception $e, int $fileId): SidecarResult {
		$result = SidecarResult::ofFailure($e);
		if ($result === SidecarResult::Failed) {
			$this->logger->warning('A sidecar could not be read', ['fileId' => $fileId, 'exception' => $e]);
		}
		return $result;
	}
}
