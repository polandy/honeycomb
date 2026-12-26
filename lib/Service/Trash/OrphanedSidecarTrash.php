<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\OrphanedSidecarRule;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Support\LockWait;
use OCP\App\IAppManager;
use OCP\Files\File;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Moves confirmed orphaned sidecars into the trash bin, each checked again, never deleted for good (XMP-009, ADR 0047). */
final class OrphanedSidecarTrash {
	/** How long a delete waits for a lock another request holds, as a trash does (DELETE-001.19). */
	private const int LOCK_WAIT_SECONDS = 10;

	public function __construct(
		private UserPhotos $photos,
		private IAppManager $appManager,
		private TrashBinGuard $trashBinGuard,
		private TrashNameSpacing $spacing,
		private LoggerInterface $logger,
		private LockWait $lockWait,
		private FileAudit $audit,
		private OriginalsGuard $originals,
		private TrashBinArrival $arrival,
	) {
	}

	/**
	 * Trashes each sidecar that is still unchanged and orphaned, and reports each in the order sent.
	 * @param array<array-key, mixed> $sidecars
	 * @return list<array{fileId: int, result: TrashResult}>
	 * @param ?\Closure(): void $afterEach runs after each sidecar, so a job can keep its lease
	 * @throws OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws InvalidRequestException for a malformed request; nothing is touched
	 * @throws TrashBinDisabledException when deleting would not be restorable; nothing is touched
	 */
	public function trash(IUser $user, array $sidecars, ?\Closure $afterEach = null): array {
		$this->originals->refuse();
		$sidecars = self::parse($sidecars);
		if (!$this->appManager->isEnabledForUser('files_trashbin', $user)) {
			throw new TrashBinDisabledException('The trash bin is disabled for the user');
		}
		$userFolder = $this->photos->userFolder($user);
		$results = [];
		foreach ($sidecars as $sidecar) {
			$file = $this->photos->sidecar($userFolder, $sidecar['fileId']);
			$result = $file === null ? TrashResult::NotFound : $this->check($user, $file, $sidecar['etag']);
			if ($file !== null && $result === TrashResult::Trashed) {
				$fileId = $file->getId();
				$result = $this->trashSpaced($user, $file);
				$this->audit->record(AuditAction::SidecarTrash, $user->getUID(), $fileId, $result->value);
			}
			$results[] = ['fileId' => $sidecar['fileId'], 'result' => $result];
			if ($afterEach !== null) {
				$afterEach();
			}
		}
		return $results;
	}

	/** The sidecar's move to the trash bin, one delete of the user at a time; `Locked` when another request kept them for the whole wait (DELETE-001.25). */
	private function trashSpaced(IUser $user, File $file): TrashResult {
		try {
			return $this->spacing->trash($user->getUID(), $file, fn (): TrashResult => $this->delete($user, $file));
		} catch (LockedException) {
			return TrashResult::Locked;
		}
	}

	/** `Trashed` when the sidecar may go, else why it stays. */
	private function check(IUser $user, File $file, string $etag): TrashResult {
		if ($file->getEtag() !== $etag) {
			return TrashResult::Changed;
		}
		if (!$file->isDeletable() || !OrphanedSidecarRule::isOwnStorage($file)) {
			return TrashResult::NotPermitted;
		}
		try {
			if (!OrphanedSidecarRule::isOrphan($file, $file->getParent()->getDirectoryListing())) {
				return TrashResult::NotOrphaned;
			}
		} catch (NotFoundException) {
			return TrashResult::NotFound;
		} catch (NotPermittedException) {
			return TrashResult::NotPermitted;
		}
		return $this->trashBinGuard->refusal($user->getUID(), $file) ?? TrashResult::Trashed;
	}

	/** Moves the sidecar into the trash bin and returns `Trashed` or the failure. */
	private function delete(IUser $user, File $file): TrashResult {
		$fileId = $file->getId();
		try {
			$this->lockWait->run(self::LOCK_WAIT_SECONDS, $file->delete(...));
			if ($this->arrival->kept($fileId)) {
				return TrashResult::Trashed;
			}
			$this->logger->error('Nextcloud deleted an orphaned sidecar for good instead of moving it to the trash bin', ['fileId' => $fileId, 'user' => $user->getUID()]);
			return TrashResult::Failed;
		} catch (NotPermittedException) {
			return TrashResult::NotPermitted;
		} catch (LockedException) {
			return TrashResult::Locked;
		} catch (NotFoundException) {
			return TrashResult::NotFound;
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException $e) {
			$this->logger->warning('An orphaned sidecar could not be moved to the trash bin', ['fileId' => $fileId, 'exception' => $e]);
			return TrashResult::Failed;
		}
	}

	/**
	 * @param array<array-key, mixed> $sidecars
	 * @return list<array{fileId: int, etag: string}>
	 * @throws InvalidRequestException
	 */
	private static function parse(array $sidecars): array {
		if (!array_is_list($sidecars)) {
			throw InvalidRequestException::because(Reason::NotAList, 'sidecars must be a list');
		}
		if (count($sidecars) > Limits::REQUEST_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::REQUEST_FILES . ' sidecars');
		}
		$parsed = [];
		/** @var mixed $sidecar */
		foreach ($sidecars as $sidecar) {
			$fileId = is_array($sidecar) ? $sidecar['fileId'] ?? null : null;
			$etag = is_array($sidecar) ? $sidecar['etag'] ?? null : null;
			if (!is_int($fileId) || $fileId < 1 || !is_string($etag) || $etag === '') {
				throw InvalidRequestException::because(Reason::BadValue, 'Each sidecar must have a positive fileId and an etag');
			}
			$parsed[] = ['fileId' => $fileId, 'etag' => $etag];
		}
		FileIds::eachOnce(array_column($parsed, 'fileId'));
		return $parsed;
	}
}
