<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyFileKind;
use OCA\Honeycomb\Domain\Copy\CopyFileOutcome;
use OCA\Honeycomb\Domain\Copy\CopyFileReason;
use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyPhoto;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;
use OCA\Honeycomb\Domain\Copy\CopySource;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Service\Files\ShareRights;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\Exception as DbException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use Psr\Log\LoggerInterface;

/** Copies one photo into the target all or nothing, saving each copy before the next, so a stopped runner leaves nothing it cannot find (MOVE-006.7, ADR 0112). */
final class PhotoCopier {
	private const int LOCK_WAIT_SECONDS = 10;
	/** The key of a sidecar the job creates, beside the source files' indexes. */
	private const string NEW_SIDECAR = 'new';
	private const string SIDECAR_ENDING = '.xmp';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private CopyJobStore $store,
		private ConflictCheck $conflicts,
		private CopiedDecisions $decisions,
		private LockWait $lockWait,
		private TrashNameSpacing $spacing,
		private NameLock $names,
		private FileAudit $audit,
		private ITimeFactory $clock,
		private LoggerInterface $logger,
	) {
	}

	/** Copies the photo and saves it with its result; a photo a stopped runner left half copied loses that half first (MOVE-006.18). */
	public function copyPhoto(CopyJob $job, Folder $userFolder, Folder $target, CopyItem $item, bool $inLibrary): void {
		if ($item->created !== []) {
			$this->removeCopies($job->userId, $userFolder, $item->created);
			$item = $this->save($item->with(CopyPhotoResult::Pending, [], []));
		}
		$sources = (new CopyPhoto($item->files, $item->xmp))->filesOf($job->mode);
		if ($sources === []) {
			$this->save($item->with(CopyPhotoResult::Skipped, array_map(static fn (CopySource $source): CopyFileOutcome => CopyFileOutcome::notCopied($source->fileId, '', CopyFileOutcome::SKIPPED, CopyFileReason::Nothing), $item->files), []));
			return;
		}
		$files = [];
		$refusals = [];
		foreach ($sources as $index => $source) {
			$file = $this->photos->listed($userFolder, $source->fileId);
			if ($file === null) {
				$refusals[$index] = CopyFileReason::NotFound;
			} elseif ($file->getEtag() !== $source->etag) {
				$refusals[$index] = CopyFileReason::Changed;
			} elseif (!ShareRights::canCopyInto($file, $target)) {
				$refusals[$index] = CopyFileReason::NotPermitted;
			} else {
				$files[$index] = $file;
			}
		}
		if ($refusals !== []) {
			$this->save($item->with(CopyPhotoResult::Failed, self::left($sources, $files, $refusals, CopyFileOutcome::FAILED), []));
			return;
		}
		$wanted = array_map(static fn (File $file): string => $file->getName(), $files);
		$newSidecar = self::newSidecarName($job, $item, $sources, $files);
		if ($newSidecar !== null) {
			$wanted[self::NEW_SIDECAR] = $newSidecar;
		}
		$plan = $this->conflicts->plan($job, $target, $wanted);
		if ($plan->refusals !== []) {
			$this->save($item->with($plan->skip ? CopyPhotoResult::Skipped : CopyPhotoResult::Failed, self::left($sources, $files, $plan->refusals, $plan->skip ? CopyFileOutcome::SKIPPED : CopyFileOutcome::FAILED), []));
			return;
		}
		$this->copyFiles($job, $userFolder, $target, $this->save($item->with(CopyPhotoResult::Copying, [], [])), $sources, $files, $plan, $inLibrary);
	}

	/** Removes the half copy a killed runner left and lets its photo wait again; whether none is left, as a file that resists stays noted for *Undo* (MOVE-006.42). */
	public function removeHalfCopy(CopyJob $job, Folder $userFolder): bool {
		$whole = true;
		foreach ($this->store->items($job->id, [CopyPhotoResult::Copying]) as $item) {
			$left = $this->removeCopies($job->userId, $userFolder, $item->created);
			$this->save($item->with($left === [] ? CopyPhotoResult::Pending : CopyPhotoResult::Copying, [], $left));
			$whole = $whole && $left === [];
		}
		return $whole;
	}

	/**
	 * @param list<CopySource> $sources
	 * @param array<int, File> $files
	 */
	private function copyFiles(CopyJob $job, Folder $userFolder, Folder $target, CopyItem $item, array $sources, array $files, NamePlan $plan, bool $inLibrary): void {
		$created = [];
		$outcomes = [];
		$copies = [];
		foreach ([...array_keys($files), ...(isset($plan->names[self::NEW_SIDECAR]) ? [self::NEW_SIDECAR] : [])] as $key) {
			$name = $plan->names[$key];
			$replaced = false;
			try {
				if (isset($plan->replace[$key])) {
					$this->replace($job->userId, $plan->replace[$key], $plan->forGood[$key] ?? false);
					$replaced = true;
				}
				$copy = $this->names->place($target, $name, fn (): Node => $key === self::NEW_SIDECAR
					? $target->newFile($name, (string)$item->xmp)
					: $files[$key]->copy($target->getPath() . '/' . $name));
			} catch (\Throwable $e) {
				$this->failed($job, $userFolder, $item, $sources, $files, $created, $key, $name, $e);
				return;
			}
			$created[] = $copy->getId();
			$item = $this->save($item->with(CopyPhotoResult::Copying, [], $created));
			$this->audit->record($key === self::NEW_SIDECAR ? AuditAction::SidecarCreate : AuditAction::Copy, $job->userId, $copy->getId(), CopyFileOutcome::COPIED, [FileAudit::TARGET_FOLDER_ID => $target->getId()]);
			if ($key !== self::NEW_SIDECAR && $job->writeDecisions && $item->xmp !== null && $sources[$key]->kind === CopyFileKind::Sidecar && $copy instanceof File) {
				$packet = $item->xmp;
				try {
					$this->lockWait->run(self::LOCK_WAIT_SECONDS, fn (): mixed => $copy->putContent($packet));
				} catch (\Throwable $e) {
					$this->failed($job, $userFolder, $item, $sources, $files, $created, $key, $name, $e);
					return;
				}
			}
			$sourceId = $key === self::NEW_SIDECAR ? 0 : $files[$key]->getId();
			$outcomes[] = CopyFileOutcome::copied($sourceId, $name, $copy->getId(), rtrim($job->target, '/') . '/' . $name, $copy->getEtag(), $replaced);
			if ($sourceId !== 0) {
				$copies[$sourceId] = $copy->getId();
			}
		}
		if ($inLibrary) {
			$this->copyRows($job->userId, $copies);
		}
		$this->save($item->with(CopyPhotoResult::Copied, $outcomes, $created));
	}

	/**
	 * Removes the photo's copies so far and saves it `failed`: the failing file with its reason, the others `skipped`.
	 * @param list<CopySource> $sources
	 * @param array<int, File> $files
	 * @param list<int> $created
	 */
	private function failed(CopyJob $job, Folder $userFolder, CopyItem $item, array $sources, array $files, array $created, int|string $key, string $name, \Throwable $e): void {
		$reason = CopyFileReason::of($e);
		$this->logger->warning('A file could not be copied', ['fileId' => is_int($key) ? $files[$key]->getId() : null, 'reason' => $reason->value, 'exception' => $e]);
		$this->removeCopies($job->userId, $userFolder, $created);
		$outcomes = self::left($sources, $files, is_int($key) ? [$key => $reason] : [], CopyFileOutcome::FAILED);
		if (!is_int($key)) {
			$outcomes[] = CopyFileOutcome::notCopied(0, $name, CopyFileOutcome::FAILED, $reason);
		}
		$this->save($item->with(CopyPhotoResult::Failed, $outcomes, []));
	}

	/** Sends the file at the copy's name to the trash bin, or deletes it for good once the start confirmed it (ADR 0048). */
	private function replace(string $userId, File $taken, bool $forGood): void {
		$fileId = $taken->getId();
		try {
			$delete = fn (): mixed => $this->lockWait->run(self::LOCK_WAIT_SECONDS, $taken->delete(...));
			$forGood ? $delete() : $this->spacing->trash($userId, $taken, $delete);
		} catch (\Throwable $e) {
			$this->audit->record(AuditAction::Replace, $userId, $fileId, CopyFileReason::of($e)->value);
			throw $e;
		}
		$this->audit->record(AuditAction::Replace, $userId, $fileId, ($forGood ? TrashResult::Deleted : TrashResult::Trashed)->value);
		if ($forGood) {
			$this->logger->warning('A file was replaced permanently', ['fileId' => $fileId, 'user' => $userId]);
		}
	}

	/**
	 * Moves the copies made for a photo that did not finish to the trash bin; they are copies of files that stay.
	 * @param list<int> $fileIds
	 * @return list<int> the copies that could not be removed
	 */
	private function removeCopies(string $userId, Folder $userFolder, array $fileIds): array {
		$left = [];
		foreach ($fileIds as $fileId) {
			$copy = $userFolder->getFirstNodeById($fileId);
			if (!$copy instanceof File) {
				continue;
			}
			try {
				$this->spacing->trash($userId, $copy, fn (): mixed => $this->lockWait->run(self::LOCK_WAIT_SECONDS, $copy->delete(...)));
				$this->audit->record(AuditAction::Trash, $userId, $fileId, TrashResult::Trashed->value);
			} catch (\Throwable $e) {
				$left[] = $fileId;
				$this->audit->record(AuditAction::Trash, $userId, $fileId, CopyFileReason::of($e)->value);
				$this->logger->warning('A half-made copy could not be removed', ['fileId' => $fileId, 'exception' => $e]);
			}
		}
		return $left;
	}

	/** @param array<int, int> $copies */
	private function copyRows(string $userId, array $copies): void {
		try {
			$this->decisions->carry($userId, $copies, $this->clock->getTime());
		} catch (DbException $e) {
			// The copies stay; only their decision is missing.
			$this->logger->error('The decisions of copied files could not be written', ['exception' => $e]);
		}
	}

	private function save(CopyItem $item): CopyItem {
		$this->store->saveItem($item);
		return $item;
	}

	/**
	 * The name of a sidecar to create for decisions: after the first copied RAW, else the first copied file; null when the photo brings one, the mode has none or nothing is to write.
	 * @param list<CopySource> $sources
	 * @param array<int, File> $files
	 */
	private static function newSidecarName(CopyJob $job, CopyItem $item, array $sources, array $files): ?string {
		$kinds = array_map(static fn (CopySource $source): CopyFileKind => $source->kind, $sources);
		if (!$job->writeDecisions || $item->xmp === null || !$job->mode->takes(CopyFileKind::Sidecar) || in_array(CopyFileKind::Sidecar, $kinds, true)) {
			return null;
		}
		$raw = array_search(CopyFileKind::Raw, $kinds, true);
		return $files[$raw === false ? 0 : $raw]->getName() . self::SIDECAR_ENDING;
	}

	/**
	 * Each file's outcome when the photo is left: the refused ones with their reason, the others `skipped`.
	 * @param list<CopySource> $sources
	 * @param array<int, File> $files
	 * @param array<int|string, CopyFileReason> $refusals
	 * @return list<CopyFileOutcome>
	 */
	private static function left(array $sources, array $files, array $refusals, string $result): array {
		$skipReason = $result === CopyFileOutcome::FAILED ? CopyFileReason::Skipped : null;
		return array_map(static fn (CopySource $source, int $index): CopyFileOutcome => CopyFileOutcome::notCopied(
			$source->fileId,
			isset($files[$index]) ? $files[$index]->getName() : '',
			isset($refusals[$index]) ? $result : CopyFileOutcome::SKIPPED,
			$refusals[$index] ?? $skipReason,
		), $sources, array_keys($sources));
	}
}
