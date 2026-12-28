<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Files\StorageFreshness;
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
 * @psalm-type Lookup = array{fileId: int, result: SidecarResult, content?: string, etag?: string, size?: int|float, mtime?: int}
 */
final class SidecarReader {
	public function __construct(
		private UserPhotos $photos,
		private LoggerInterface $logger,
		private StorageFreshness $freshness,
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
		$userFolder = $this->photos->userFolder($user);
		$room = SidecarLimits::MAX_REQUEST_BYTES;
		$deferring = false;
		return array_map(/** @return Lookup */ function (int $fileId) use ($userFolder, &$room, &$deferring): array {
			$answer = $deferring ? ['result' => SidecarResult::Deferred] : $this->read($userFolder, $fileId, $room);
			$deferring = $answer['result'] === SidecarResult::Deferred;
			return ['fileId' => $fileId, ...$answer];
		}, $fileIds);
	}

	/**
	 * Reads one sidecar if its bytes fit the `$room` left of the answer, which they then use up.
	 * @return array{result: SidecarResult, content?: string, etag?: string, size?: int|float, mtime?: int}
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
		$room -= strlen($bytes);
		return ['result' => SidecarResult::Read, 'content' => base64_encode($bytes), 'etag' => $etag, 'size' => $size, 'mtime' => $mtime];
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
