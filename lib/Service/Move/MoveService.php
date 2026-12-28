<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Move;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\StatsMetric;
use OCA\Honeycomb\Domain\Store\FileRowCarryOver;
use OCA\Honeycomb\Service\Files\FolderContents;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Stats\StatsCount;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\App\IAppManager;
use OCP\DB\Exception as DbException;
use OCP\Files\AlreadyExistsException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/**
 * Moves whole pictures, each checked whole first, to the client's paths in their storage, back when one file fails; a replaced file goes to the trash bin or, once confirmed, for good (ADR 0018, ADR 0036, ADR 0048, MOVE-002.10, .14, STATS-001.31, .102).
 * @psalm-type Outcome = array{fileId: int, result: MoveResult, replaced: bool, path?: string, newFileId?: int, etag?: string}
 */
final class MoveService {
	/** How long a step waits for a file another request holds, as the warm-up rendering its previews. */
	private const int LOCK_WAIT_SECONDS = 10;

	public function __construct(
		private UserPhotos $photos,
		private IAppManager $appManager,
		private FileRowCarryOver $fileRows,
		private LoggerInterface $logger,
		private StatsService $stats,
		private TrashBinGuard $trashBin,
		private LockWait $lockWait,
		private TrashNameSpacing $spacing,
		private NameLock $names,
		private OriginalsGuard $originals,
		private FileAudit $audit,
		private FolderContents $contents,
	) {
	}

	/**
	 * Moves the files of each picture and reports each file, pictures and files in the order sent.
	 * @param array<array-key, mixed> $pictures
	 * @return list<list<Outcome>>
	 * @throws InvalidRequestException for a malformed request; nothing is touched
	 * @throws OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws TrashBinDisabledException when a replace would not be restorable; nothing is touched
	 */
	public function move(IUser $user, array $pictures): array {
		$pictures = MoveRequest::pictures($pictures);
		$this->originals->refuse();
		$replaces = array_filter(array_merge(...$pictures), static fn (MoveFile $file): bool => $file->replaceFileId !== null);
		if ($replaces !== [] && !$this->appManager->isEnabledForUser('files_trashbin', $user)) {
			throw new TrashBinDisabledException('The trash bin is disabled for the user');
		}
		$userFolder = $this->photos->userFolder($user);
		$results = [];
		$count = 0;
		foreach ($pictures as $picture) {
			$relocated = false;
			$results[] = $this->movePicture($user->getUID(), $userFolder, $picture, $relocated);
			$count += $relocated ? 1 : 0;
		}
		$this->stats->count($user, new StatsCount(StatsMetric::PicturesMoved, $count));
		return $results;
	}

	/**
	 * @param non-empty-list<MoveFile> $picture
	 * @param-out bool $relocated whether every file is `Moved` and at least one was not already in place
	 * @return list<Outcome>
	 */
	private function movePicture(string $userId, Folder $userFolder, array $picture, bool &$relocated): array {
		$checked = array_map(fn (MoveFile $file): CheckedMove|MoveResult => $this->checkSafely($userId, $userFolder, $file), $picture);
		$moves = array_filter($checked, static fn (CheckedMove|MoveResult $move): bool => $move instanceof CheckedMove);
		if (count($moves) !== count($checked)) {
			$relocated = false;
			return array_map(static fn (MoveFile $file, CheckedMove|MoveResult $move): array => [
				'fileId' => $file->fileId,
				'result' => $move instanceof MoveResult ? $move : MoveResult::Skipped,
				'replaced' => false,
			], $picture, $checked);
		}
		$outcomes = $this->moveInOrder($userId, $userFolder, $moves);
		$relocated = array_filter($moves, static fn (CheckedMove $move): bool => !$move->stays) !== []
			&& array_filter($outcomes, static fn (array $outcome): bool => $outcome['result'] !== MoveResult::Moved) === [];
		return array_map(static fn (MoveFile $file, array $outcome): array => ['fileId' => $file->fileId] + $outcome, $picture, $outcomes);
	}

	/**
	 * Moves the members, then the sidecars; at the first failure the moved files go back, last first, and the folders the move created are removed.
	 * @param array<int, CheckedMove> $moves
	 * @return list<array{result: MoveResult, replaced: bool, path?: string, newFileId?: int, etag?: string}> in the order of `$moves`
	 */
	private function moveInOrder(string $userId, Folder $userFolder, array $moves): array {
		$sidecars = array_filter($moves, static fn (CheckedMove $move): bool => PhotoFiles::isSidecar($move->source));
		$outcomes = array_fill_keys(array_keys($moves), ['result' => MoveResult::Skipped, 'replaced' => false]);
		/** @var array<int, Node> $moved */
		$moved = [];
		$created = new CreatedFolders($userId, $this->spacing, $this->logger, $this->contents);
		foreach (array_diff_key($moves, $sidecars) + $sidecars as $index => $move) {
			$replaced = false;
			try {
				$moved[$index] = $this->moveFile($userId, $userFolder, $move, $replaced, $created);
				$this->carryOver($move->source->getId(), $moved[$index]);
				$outcomes[$index] = self::moved($move, $moved[$index], $replaced);
				$this->auditMove($userId, $move, MoveResult::Moved, $moved[$index]);
			} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|AlreadyExistsException|DbException|NotPermittedException|LockedException|NotFoundException $e) {
				$outcomes[$index] = ['result' => $this->failure($e, $move->source), 'replaced' => $replaced];
				$this->auditMove($userId, $move, $outcomes[$index]['result']);
				$outcomes = $this->rollBack($userId, $userFolder, $moved, $moves, $outcomes, $created);
				break;
			} catch (\Throwable $e) {
				// A bug must not strand the moved files or lose the report, so they go back and the file fails.
				$this->logger->error('A file could not be moved', ['fileId' => $move->source->getId(), 'exception' => $e]);
				$outcomes[$index] = ['result' => MoveResult::Failed, 'replaced' => $replaced];
				$this->auditMove($userId, $move, MoveResult::Failed);
				$outcomes = $this->rollBack($userId, $userFolder, $moved, $moves, $outcomes, $created);
				break;
			}
		}
		return array_values($outcomes);
	}

	/**
	 * @param array<int, Node> $moved
	 * @param array<int, CheckedMove> $moves
	 * @param array<int, array{result: MoveResult, replaced: bool, path?: string, newFileId?: int, etag?: string}> $outcomes
	 * @return array<int, array{result: MoveResult, replaced: bool, path?: string, newFileId?: int, etag?: string}>
	 */
	private function rollBack(string $userId, Folder $userFolder, array $moved, array $moves, array $outcomes, CreatedFolders $created): array {
		foreach (array_reverse($moved, true) as $back => $node) {
			$outcomes[$back] = $this->moveBack($userId, $userFolder, $node, $moves[$back]) ? ['result' => MoveResult::MovedBack, 'replaced' => $outcomes[$back]['replaced']] : $outcomes[$back];
		}
		$created->removeEmpty();
		return $outcomes;
	}

	/**
	 * Creates the missing folders, noted in `$created`, and moves the file into its place; a file to replace is trashed in between (MOVE-002.15).
	 * @param-out bool $replaced
	 */
	private function moveFile(string $userId, Folder $userFolder, CheckedMove $move, bool &$replaced, CreatedFolders $created): Node {
		if ($move->stays) {
			return $move->source;
		}
		$folder = $created->ensure($userFolder, dirname($move->path));
		$target = $userFolder->getPath() . $move->path;
		if ($move->replace === null) {
			return $this->names->place($folder, basename($target), fn (): Node => $move->source->move($target));
		}
		$waiting = TemporaryName::of($move->source->getId(), basename($move->path));
		$temp = $this->names->place($folder, $waiting, fn (): Node => $move->source->move($folder->getPath() . '/' . $waiting));
		try {
			$this->replaceTarget($userId, $move->replace, $move->replacesForGood, $replaced);
			return $this->names->place($folder, basename($target), fn (): Node => $temp->move($target));
		} catch (\Throwable $e) {
			if (!$this->moveBack($userId, $userFolder, $temp, $move, $move->source->getId())) {
				$this->logger->warning('A file stays under its temporary name', ['fileId' => $temp->getId(), 'sourceFileId' => $move->source->getId()]);
			}
			throw $e;
		}
	}

	/**
	 * Trashes the file to replace, or deletes it for good logged without its path.
	 * @param-out bool $replaced
	 */
	private function replaceTarget(string $userId, File $replace, bool $forGood, bool &$replaced): void {
		$fileId = $replace->getId();
		try {
			$delete = fn (): mixed => $this->lockWait->run(self::LOCK_WAIT_SECONDS, $replace->delete(...));
			$forGood ? $delete() : $this->spacing->trash($userId, $replace, $delete);
		} catch (\Throwable $e) {
			$this->audit->record(AuditAction::Replace, $userId, $fileId, MoveResult::of($e)->value);
			throw $e;
		}
		$replaced = true;
		$this->audit->record(AuditAction::Replace, $userId, $fileId, ($forGood ? TrashResult::Deleted : TrashResult::Trashed)->value);
		if ($forGood) {
			$this->logger->warning('A file was replaced permanently', ['fileId' => $fileId, 'user' => $userId]);
		}
	}

	/**
	 * Moves the file to its old path unless another file took it; whether it went.
	 * @param ?int $rowsAt the file id the rows are under when it is not the node's, as for a file waiting under its temporary name
	 */
	private function moveBack(string $userId, Folder $userFolder, Node $node, CheckedMove $move, ?int $rowsAt = null): bool {
		if ($move->stays) {
			return false;
		}
		$fileId = $node->getId();
		try {
			$folder = MoveFolders::deepestFolder($userFolder, dirname((string)$userFolder->getRelativePath($move->from)));
			if ($folder?->getPath() !== dirname($move->from)) {
				throw new NotFoundException('The old folder is gone');
			}
			$back = $this->names->place($folder, basename($move->from), fn (): Node => $node->move($move->from));
			$this->auditMove($userId, $move, MoveResult::MovedBack, $back, $fileId);
			$this->carryOver($rowsAt ?? $fileId, $back);
			return true;
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException|AlreadyExistsException|DbException $e) {
			$this->auditMove($userId, $move, MoveResult::of($e), null, $fileId);
			$this->logger->warning('A moved file could not be moved back', ['fileId' => $fileId, 'exception' => $e]);
			return false;
		}
	}

	/** Carries every user's rows of the file over when the move gave it a new id; a failure leaves them all, is logged and the file stays moved. */
	private function carryOver(int $fileId, Node $node): void {
		$newFileId = $node->getId();
		if ($newFileId === $fileId) {
			return;
		}
		try {
			$this->fileRows->carryOver($fileId, $newFileId);
		} catch (DbException $e) {
			// A move is not undone for lost rows.
			$this->logger->error('The rows of a file could not follow it to a new file id', ['fileId' => $fileId, 'newFileId' => $newFileId, 'exception' => $e]);
		}
	}

	/** Audits one move step: the file's id before the step unless `$fileId` names the one the step acts on, and the folder it went to when it did. */
	private function auditMove(string $userId, CheckedMove $move, MoveResult $result, ?Node $moved = null, ?int $fileId = null): void {
		if ($move->stays) {
			return;
		}
		$this->audit->record(AuditAction::Move, $userId, $fileId ?? $move->source->getId(), $result->value, self::targetOf($moved));
	}

	/**
	 * The folder id a moved file now sits in, none when it cannot be read: the audit must not fail the move.
	 * @return array<string, int>
	 */
	private static function targetOf(?Node $moved): array {
		try {
			return $moved === null ? [] : [FileAudit::TARGET_FOLDER_ID => $moved->getParent()->getId()];
		} catch (\Throwable) {
			return [];
		}
	}

	/** Why the file did not move, logged with the file id. */
	private function failure(\Exception $e, File $source): MoveResult {
		$result = MoveResult::of($e);
		$this->logger->warning('A file could not be moved', ['fileId' => $source->getId(), 'result' => $result->value, 'exception' => $e]);
		return $result;
	}

	/** @return array{result: MoveResult, replaced: bool, path: string, newFileId: int, etag: string} */
	private static function moved(CheckedMove $move, Node $node, bool $replaced): array {
		return ['result' => MoveResult::Moved, 'replaced' => $replaced, 'path' => $move->path, 'newFileId' => $node->getId(), 'etag' => $node->getEtag()];
	}

	/** Like `check()`, but a file that cannot be read is `Failed` instead of an error for the whole request. */
	private function checkSafely(string $userId, Folder $userFolder, MoveFile $file): CheckedMove|MoveResult {
		try {
			return $this->check($userId, $userFolder, $file);
		} catch (LockedException) {
			return MoveResult::Locked;
		} catch (\Throwable $e) {
			$this->logger->warning('A file could not be checked for a move', ['fileId' => $file->fileId, 'exception' => $e]);
			return MoveResult::Failed;
		}
	}

	/** The move to make, or why the file may not move. */
	private function check(string $userId, Folder $userFolder, MoveFile $file): CheckedMove|MoveResult {
		$source = $this->photos->listed($userFolder, $file->fileId);
		if ($source === null) {
			return MoveResult::NotFound;
		}
		if ($source->getEtag() !== $file->etag) {
			return MoveResult::Changed;
		}
		if (!$source->isDeletable()) {
			return MoveResult::NotPermitted;
		}
		try {
			$target = MoveFolders::existing($userFolder, $file->path);
			$parent = MoveFolders::deepestFolder($userFolder, dirname($file->path));
		} catch (NotPermittedException) {
			return MoveResult::NotPermitted;
		}
		if ($target !== null && $target->getId() === $source->getId()) {
			return new CheckedMove($source, $file->path, null, true);
		}
		if ($parent === null) {
			return MoveResult::Exists;
		}
		$storage = StorageRoot::of($userFolder, $source);
		if (StorageRoot::of($userFolder, $parent) !== $storage || ($target !== null && StorageRoot::of($userFolder, $target) !== $storage)) {
			return MoveResult::OtherStorage;
		}
		if (!$parent->isCreatable()) {
			return MoveResult::NotPermitted;
		}
		if ($target === null) {
			return new CheckedMove($source, $file->path, null, false);
		}
		$replaceable = $target instanceof File && $target->getId() === $file->replaceFileId && $target->getEtag() === $file->replaceEtag;
		if (!$replaceable) {
			return MoveResult::Exists;
		}
		if (!$target->isDeletable()) {
			return MoveResult::NotPermitted;
		}
		$refusal = $this->trashBin->refusal($userId, $target);
		if ($refusal === null || ($file->replacePermanent && $this->originals->permanentAllowed())) {
			return new CheckedMove($source, $file->path, $target, false, $refusal !== null);
		}
		return $refusal === TrashResult::TooLarge ? MoveResult::TooLarge : MoveResult::NoTrashBin;
	}
}
