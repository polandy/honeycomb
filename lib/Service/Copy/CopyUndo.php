<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyFileOutcome;
use OCA\Honeycomb\Domain\Copy\CopyFileReason;
use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\Files\File;
use OCP\Files\Folder;
use Psr\Log\LoggerInterface;

/** Moves the copies a job made for one photo to the trash bin, each only while it is the file the job created (MOVE-006.17). */
final class CopyUndo {
	private const int LOCK_WAIT_SECONDS = 10;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private CopyJobStore $store,
		private TrashBinGuard $trashBin,
		private LockWait $lockWait,
		private TrashNameSpacing $spacing,
		private FileAudit $audit,
		private LoggerInterface $logger,
	) {
	}

	/** Undoes the photo's copies and saves it `undone`; a copy that changed, vanished or would not be kept by the trash bin stays. */
	public function undo(string $userId, Folder $userFolder, CopyItem $item): void {
		$outcomes = array_map(fn (CopyFileOutcome $outcome): CopyFileOutcome => $outcome->result === CopyFileOutcome::COPIED && $outcome->newFileId !== null
			? $outcome->undone($this->trash($userId, $userFolder, $outcome->newFileId, $outcome->etag))
			: $outcome, $item->outcomes);
		$this->store->saveItem($item->with(CopyPhotoResult::Undone, $outcomes, $item->created));
	}

	/** Trashes the copy; null when it went, else why it stayed. */
	private function trash(string $userId, Folder $userFolder, int $fileId, ?string $etag): ?CopyFileReason {
		$copy = $userFolder->getFirstNodeById($fileId);
		if (!$copy instanceof File) {
			return CopyFileReason::NotFound;
		}
		if ($copy->getEtag() !== $etag) {
			return CopyFileReason::Changed;
		}
		$refusal = $this->trashBin->refusal($userId, $copy);
		if ($refusal !== null) {
			return $refusal === TrashResult::TooLarge ? CopyFileReason::TooLarge : CopyFileReason::NoTrashBin;
		}
		try {
			$this->spacing->trash($userId, $copy, fn (): mixed => $this->lockWait->run(self::LOCK_WAIT_SECONDS, $copy->delete(...)));
		} catch (\Throwable $e) {
			$reason = CopyFileReason::of($e);
			$this->logger->warning('A copy could not be undone', ['fileId' => $fileId, 'exception' => $e]);
			$this->audit->record(AuditAction::Trash, $userId, $fileId, $reason->value);
			return $reason;
		}
		$this->audit->record(AuditAction::Trash, $userId, $fileId, TrashResult::Trashed->value);
		return null;
	}
}
