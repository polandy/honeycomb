<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Stats\StatsCount;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCP\Files\AlreadyExistsException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotEnoughSpaceException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Saves sidecars by the checked save: check, then write in place (ADR 0017); counts the saves (ADR 0039). */
final class SidecarWriter {
	public function __construct(
		private UserPhotos $photos,
		private LoggerInterface $logger,
		private StatsService $stats,
		private StorageFreshness $freshness,
		private FileAudit $audit,
		private NameLock $names,
		private MemberEtags $memberEtags,
	) {
	}

	/**
	 * Saves each sidecar, records its ETag for its members, counts the saves and reports each, in the order sent.
	 * @param array<array-key, mixed> $sidecars
	 * @return list<array{result: SidecarResult, fileId?: int, etag?: string, size?: int|float, mtime?: int, recorded?: list<int>}>
	 * @throws InvalidRequestException for a malformed request; nothing is written
	 */
	public function save(IUser $user, array $sidecars): array {
		$sidecars = SidecarRequest::sidecars($sidecars);
		$userFolder = $this->photos->userFolder($user);
		$written = [];
		$counts = [];
		$results = array_map(function (ExistingSidecar|NewSidecar $sidecar) use ($user, $userFolder, &$written, &$counts): array {
			return $this->saveOne($user->getUID(), $userFolder, $sidecar, $written, $counts);
		}, $sidecars);
		$results = $this->recorded($user, $sidecars, $results);
		$this->stats->countSidecars($user, $written, ...$counts);
		return $results;
	}

	/**
	 * The results after recording the new ETags; a saved sidecar with members names those recorded (XMP-002.21).
	 * @param list<ExistingSidecar|NewSidecar> $sidecars
	 * @param list<array{result: SidecarResult, fileId?: int, etag?: string, size?: int|float, mtime?: int}> $results
	 * @return list<array{result: SidecarResult, fileId?: int, etag?: string, size?: int|float, mtime?: int, recorded?: list<int>}>
	 */
	private function recorded(IUser $user, array $sidecars, array $results): array {
		$etags = [];
		foreach ($results as $index => $result) {
			if (isset($result['etag'])) {
				$etags = array_fill_keys($sidecars[$index]->members, $result['etag']) + $etags;
			}
		}
		$recorded = $this->memberEtags->record($user, $etags);
		return array_map(static fn (array $result, ExistingSidecar|NewSidecar $sidecar): array => isset($result['etag']) && $sidecar->members !== []
			? $result + ['recorded' => array_values(array_intersect($sidecar->members, $recorded))]
			: $result, $results, $sidecars);
	}

	/**
	 * @param list<array{mtime: ?int, foreign: bool}> $written gains the modification time a saved sidecar had before, null for a created one, and whether it is foreign
	 * @param list<StatsCount> $counts gains the counts a saved item carried
	 * @return array{result: SidecarResult, fileId?: int, etag?: string, size?: int|float, mtime?: int}
	 */
	private function saveOne(string $userId, Folder $userFolder, ExistingSidecar|NewSidecar $sidecar, array &$written, array &$counts): array {
		$target = $this->check($userFolder, $sidecar);
		if ($target instanceof SidecarResult) {
			return ['result' => $target];
		}
		[$folder, $name, $existing] = $target;
		if (!$this->fits($folder, $sidecar->bytes, $existing)) {
			return ['result' => SidecarResult::NoSpace];
		}
		$previous = $this->previousMTime($existing);
		$action = $existing === null ? AuditAction::SidecarCreate : AuditAction::SidecarReplace;
		try {
			$saved = $existing === null ? $this->create($folder, $name, $sidecar->bytes) : $this->replace($existing, $sidecar->bytes);
			$size = $this->storedSize($saved, strlen($sidecar->bytes));
			if ($size instanceof SidecarResult) {
				$this->audit->record($action, $userId, $saved->getId(), $size->value);
				return ['result' => $size];
			}
			$foreign = $sidecar instanceof ExistingSidecar && $sidecar->foreign;
			array_push($written, ...array_map(static fn (?int $mtime): array => ['mtime' => $mtime, 'foreign' => $foreign], $previous));
			array_push($counts, ...$sidecar->counts);
			$this->audit->record($action, $userId, $saved->getId(), SidecarResult::Saved->value);
			return ['result' => SidecarResult::Saved, 'fileId' => $saved->getId(), 'etag' => $saved->getEtag(), 'size' => $size, 'mtime' => $saved->getMTime()];
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotEnoughSpaceException|NotPermittedException|LockedException|NotFoundException|AlreadyExistsException $e) {
			$result = $this->resultOf($e, $existing?->getId());
			$this->audit->record($action, $userId, $existing?->getId() ?? 0, $result->value);
			return ['result' => $result];
		}
	}

	/** The size the node reports after the write, or `failed` when it cannot be read or differs from the bytes sent (XMP-002.18). */
	private function storedSize(File $saved, int $sent): int|float|SidecarResult {
		try {
			$stored = $saved->getSize();
		} catch (InvalidPathException|NotFoundException $e) {
			$this->logger->error('The size of a saved sidecar could not be read', ['fileId' => $saved->getId(), 'exception' => $e]);
			return SidecarResult::Failed;
		}
		if ($stored !== $sent) {
			$this->logger->error('A sidecar was stored with another size than sent', ['fileId' => $saved->getId(), 'expected' => $sent, 'stored' => $stored]);
			return SidecarResult::Failed;
		}
		return $stored;
	}

	/**
	 * The modification time of the sidecar a save replaces, null for a created one, or nothing when it cannot be read, so the save goes on uncounted.
	 * @return list<?int>
	 */
	private function previousMTime(?File $existing): array {
		try {
			return [$existing?->getMTime()];
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException $e) {
			// Statistics are best effort; the save must not fail for them.
			$this->logger->warning('Could not read the modification time of a sidecar to count it', ['exception' => $e]);
			return [];
		}
	}

	/**
	 * The folder and name to save to with the sidecar it replaces, or why the sidecar may not be saved.
	 * @return array{Folder, string, ?File}|SidecarResult
	 */
	private function check(Folder $userFolder, ExistingSidecar|NewSidecar $sidecar): array|SidecarResult {
		if ($sidecar instanceof NewSidecar) {
			return $this->checkNew($userFolder, $sidecar->path);
		}
		$node = $this->photos->sidecar($userFolder, $sidecar->fileId);
		if ($node === null) {
			return SidecarResult::NotFound;
		}
		try {
			if ($this->freshness->changedBehindCache($node)) {
				return $this->freshness->rescan($node) === '' ? SidecarResult::NotFound : SidecarResult::Changed;
			}
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException $e) {
			return $this->resultOf($e, $node->getId());
		}
		if ($node->getEtag() !== $sidecar->etag || $node->getSize() !== $sidecar->size) {
			return SidecarResult::Changed;
		}
		if (!$node->isUpdateable()) {
			return SidecarResult::NotPermitted;
		}
		return [$node->getParent(), $node->getName(), $node];
	}

	/** @return array{Folder, string, null}|SidecarResult */
	private function checkNew(Folder $userFolder, string $path): array|SidecarResult {
		$image = $this->imageOf($userFolder, $path);
		if ($image === null) {
			return SidecarResult::NotFound;
		}
		$folder = $image->getParent();
		$name = basename($path);
		try {
			if ($this->freshness->foundOnStorage($folder, $name) || $folder->nodeExists($name)) {
				return SidecarResult::Changed;
			}
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException $e) {
			return $this->resultOf($e, null);
		}
		return $folder->isCreatable() ? [$folder, $name, null] : SidecarResult::NotPermitted;
	}

	/** The image a new sidecar's path belongs to: `IMG.NEF.xmp` names it with its extension, `IMG.xmp` shares its base name (XMP-002.4). */
	private function imageOf(Folder $userFolder, string $path): ?File {
		$withoutExtension = substr($path, 0, -strlen('.xmp'));
		try {
			$image = $userFolder->get($withoutExtension);
		} catch (NotFoundException) {
			return $this->imageSharingBaseName($userFolder, $withoutExtension);
		}
		return $image instanceof File && PhotoFiles::isListedType($image) && !PhotoFiles::isSidecar($image) ? $image : null;
	}

	/** The first listed image of the folder whose base name is the path's file name, in no particular order. */
	private function imageSharingBaseName(Folder $userFolder, string $withoutExtension): ?File {
		try {
			$folder = $userFolder->get(dirname($withoutExtension));
		} catch (NotFoundException) {
			return null;
		}
		if (!$folder instanceof Folder) {
			return null;
		}
		$base = strtolower(basename($withoutExtension));
		foreach ($folder->getDirectoryListing() as $node) {
			if ($node instanceof File && strtolower(pathinfo($node->getName(), PATHINFO_FILENAME)) === $base
				&& PhotoFiles::isListedType($node) && !PhotoFiles::isSidecar($node)) {
				return $node;
			}
		}
		return null;
	}

	/** Whether the bytes fit the folder's free space, less the sidecar they replace; an unknown or unlimited space fits (XMP-002.12). */
	private function fits(Folder $folder, string $bytes, ?File $existing): bool {
		$free = $folder->getFreeSpace();
		return $free < 0 || strlen($bytes) - (int)($existing?->getSize() ?? 0) <= $free;
	}

	/** Creates under the lock on the name, since core's new file overwrites a taken one (ADR 0018). */
	private function create(Folder $folder, string $name, string $bytes): File {
		return $this->names->place($folder, $name, static fn (): File => $folder->newFile($name, $bytes));
	}

	/** Writes in place, so the sidecar keeps its file id and its replaced bytes become a version (XMP-002.11). */
	private function replace(File $sidecar, string $bytes): File {
		$sidecar->putContent($bytes);
		return $sidecar;
	}

	private function resultOf(\Exception $e, ?int $fileId): SidecarResult {
		return match (true) {
			$e instanceof NotEnoughSpaceException => SidecarResult::NoSpace,
			$e instanceof NotPermittedException => SidecarResult::NotPermitted,
			$e instanceof LockedException => SidecarResult::Locked,
			$e instanceof NotFoundException => SidecarResult::NotFound,
			$e instanceof AlreadyExistsException => SidecarResult::Changed,
			default => $this->failed($e, $fileId),
		};
	}

	private function failed(\Exception $e, ?int $fileId): SidecarResult {
		$this->logger->warning('A sidecar could not be saved', ['fileId' => $fileId, 'exception' => $e]);
		return SidecarResult::Failed;
	}
}
