<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Stats\StatsService;
use OCA\Honeycomb\Service\Support\LockWait;
use OCP\App\IAppManager;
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

/** Moves whole pictures into the trash bin: each checked whole, also against its flag rows, then trashed file by file, each waiting while another request holds it (DELETE-001.19; ADR 0013, ADR 0040), files of one name in different seconds (ADR 0037); a file marked permanent the trash bin would not keep is deleted for good (ADR 0036); what was deleted is counted (STATS-001). */
final class TrashService {
	/** How long a delete waits for a lock another request holds (DELETE-001.19). */
	private const int LOCK_WAIT_SECONDS = 10;

	public function __construct(
		private UserPhotos $photos,
		private IAppManager $appManager,
		private TrashBinGuard $trashBinGuard,
		private TrashNameSpacing $spacing,
		private FlagStore $flags,
		private LoggerInterface $logger,
		private StatsService $stats,
		private LockWait $lockWait,
		private StorageFreshness $freshness,
		private OriginalsGuard $originals,
		private FileAudit $audit,
		private TrashBinArrival $arrival,
	) {
	}

	/**
	 * Trashes the files of each picture whose rows, read again right before its move, still say `$expect`, removes the rows of the files deleted and reports each file, pictures and files in the order sent.
	 * @param array<array-key, mixed> $pictures
	 * @param bool $duplicates whether the pictures are removed duplicate copies, which the statistics also count as removed duplicates (STATS-001.101)
	 * @param array<int, list<int>> $partners per picture index, files that stay but whose rows must say `$expect` too: a RAW's JPEG, which must also still lie beside it (DELETE-006.12, DELETE-006.14); with `rawRemovable` a picture that names none stays (DELETE-001.27)
	 * @param ?\Closure(): void $afterEach runs after each picture, so a run can keep its lease (DELETE-005.47)
	 * @param ?PairingRules $rules the subfolders a picture pairs across, none for the same folder
	 * @param array<int, ?array{flag: string, rows: array<int, string>}> $chosen per picture index, the flag the user saw when choosing it and those its rows had then, by file id: one decided anew since then stays (DELETE-002.49)
	 * @return list<list<array{fileId: int, result: TrashResult}>>
	 * @throws InvalidRequestException for a malformed request; nothing is touched
	 * @throws OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws TrashBinDisabledException when deleting would not be restorable; nothing is touched
	 * @throws \OCP\DB\Exception when the rows cannot be read; nothing is touched
	 */
	public function trash(IUser $user, array $pictures, mixed $expect = null, array $partners = [], bool $duplicates = false, ?\Closure $afterEach = null, ?PairingRules $rules = null, array $chosen = []): array {
		$pictures = $this->parse($pictures);
		$expectation = self::expectation($expect);
		$this->originals->refuse();
		if (!$this->appManager->isEnabledForUser('files_trashbin', $user)) {
			throw new TrashBinDisabledException('The trash bin is disabled for the user');
		}
		$userFolder = $this->photos->userFolder($user);
		// The read up front fails before anything moves; each picture reads its rows again right before it goes.
		if ($expectation !== null) {
			$this->flags->find(array_merge(...array_map(static fn (array $picture): array => array_column($picture, 'fileId'), $pictures)));
		}
		$tally = new TrashTally($expectation === TrashExpectation::RawRemovable, $duplicates);
		$results = [];
		try {
			while (true) {
				foreach ($pictures as $index => $picture) {
					$result = $this->trashPicture($user, $userFolder, $picture, $expectation, $partners[$index] ?? [], $tally, $rules?->subfolders, $chosen[$index] ?? null);
					if ($result !== null) {
						$results[$index] = $result;
						unset($pictures[$index]);
						if ($afterEach !== null) {
							$afterEach();
						}
					}
				}
				if ($pictures === []) {
					break;
				}
				$this->spacing->awaitNextSecond();
			}
		} finally {
			// Whatever escapes, the rows of the pictures already in the trash bin go with them.
			$this->removeRows($results === [] ? [] : array_merge(...$results));
		}
		ksort($results);
		$this->stats->count($user, ...$tally->counts());
		return array_values($results);
	}

	/**
	 * Removes the rows of the files deleted; the files are gone, so a failure only leaves rows the clean-up removes.
	 * @param list<array{fileId: int, result: TrashResult}> $results
	 */
	private function removeRows(array $results): void {
		$deleted = array_filter($results, static fn (array $file): bool => in_array($file['result'], [TrashResult::Trashed, TrashResult::Deleted], true));
		if ($deleted === []) {
			return;
		}
		try {
			$this->flags->remove(array_column($deleted, 'fileId'));
		} catch (\OCP\DB\Exception $e) {
			$this->logger->error('Could not remove the flag rows of trashed files', ['exception' => $e]);
		}
	}

	/** @throws InvalidRequestException */
	private static function expectation(mixed $expect): ?TrashExpectation {
		if ($expect === null) {
			return null;
		}
		$expectation = is_string($expect) ? TrashExpectation::tryFrom($expect) : null;
		if ($expectation === null) {
			throw InvalidRequestException::because(Reason::BadValue, 'expect must be rejected or rawRemovable');
		}
		return $expectation;
	}

	/**
	 * The picture's results, added to `$tally`, or null when a file to trash shares a name with one trashed in this second.
	 * @param non-empty-list<array{fileId: int, etag: string, permanent: bool}> $picture
	 * @param list<int> $partners one the user does not reach fails any expectation, whatever its row says (DELETE-006.15)
	 * @param ?array{string, string} $subfolders
	 * @param ?array{flag: string, rows: array<int, string>} $chosen
	 * @return list<array{fileId: int, result: TrashResult}>|null
	 * @throws \OCP\DB\Exception when the rows cannot be read again
	 */
	private function trashPicture(IUser $user, Folder $userFolder, array $picture, ?TrashExpectation $expectation, array $partners, TrashTally $tally, ?array $subfolders, ?array $chosen): ?array {
		$checked = array_map(fn (array $file): array|TrashResult => $this->checkSafely($user, $userFolder, $file), $picture);
		/** @var list<array{File, TrashResult}> $files */
		$files = array_filter($checked, is_array(...));
		$rows = ($expectation === null && $chosen === null) || count($files) !== count($checked) ? [] : $this->flags->find([...array_column($picture, 'fileId'), ...$partners]);
		if (count($files) !== count($checked)) {
			$results = array_map(static fn (array|TrashResult $node): TrashResult => is_array($node) ? TrashResult::Skipped : $node, $checked);
		} elseif ($chosen !== null && self::decidedAnew($rows, array_column($picture, 'fileId'), $chosen)) {
			$results = array_fill(0, count($picture), TrashResult::DecisionChanged);
		} elseif ($expectation !== null && !$expectation->holds([...self::memberRows($files, $picture, $rows), ...array_map(static fn (int $fileId): ?FileFlag => $rows[$fileId] ?? null, $partners)])) {
			$results = array_fill(0, count($picture), TrashResult::DecisionChanged);
		} elseif ($expectation !== null && ($partners !== [] || $expectation === TrashExpectation::RawRemovable) && ($refusal = $this->partnerRefusal($userFolder, $files, $partners, $subfolders)) !== null) {
			$results = array_fill(0, count($picture), $refusal);
		} elseif ($this->spacing->clear(self::namesToTrash($files))) {
			$sizes = array_map($this->size(...), array_column($files, 0));
			$results = $this->trashInOrder($user, $files);
			$tally->add($files, $results, $sizes);
		} else {
			return null;
		}
		return array_map(static fn (array $file, TrashResult $result): array => ['fileId' => $file['fileId'], 'result' => $result], $picture, $results);
	}

	/**
	 * Whether a file's row says another flag than `$chosen`; a reject set since then agrees with the delete, a cleaned-up unflagged row says the same, and so does a first row with the flag the user saw, taken from the sidecar.
	 * @param array<int, FileFlag> $rows
	 * @param list<int> $fileIds
	 * @param array{flag: string, rows: array<int, string>} $chosen
	 */
	private static function decidedAnew(array $rows, array $fileIds, array $chosen): bool {
		foreach ($fileIds as $fileId) {
			$now = ($rows[$fileId] ?? null)?->flag;
			$before = $chosen['rows'][$fileId] ?? null;
			$same = match (true) {
				$now === null => $before === null || $before === Flag::Unflagged->value,
				$before === null => $now->value === $chosen['flag'],
				default => $now->value === $before,
			};
			if (!$same && $now !== Flag::Rejected) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Why a RAW must stay for the files it leaves behind: one of `$partners` is no photo beside it any more, so the RAW is the photo; null when all are.
	 * @param array<int, array{File, TrashResult}> $files the RAW first
	 * @param list<int> $partners
	 * @param ?array{string, string} $subfolders
	 */
	private function partnerRefusal(Folder $userFolder, array $files, array $partners, ?array $subfolders): ?TrashResult {
		$raw = array_values($files)[0][0];
		$forGood = in_array(TrashResult::Deleted, array_column($files, 1), true);
		try {
			$members = array_map(static fn (array $file): int => $file[0]->getId(), $files);
			foreach ($partners as $fileId) {
				$partner = $this->photos->photo($userFolder, $fileId);
				if ($partner === null || in_array($fileId, $members, true) || !self::beside($raw, $partner, $subfolders) || ($forGood && $this->freshness->rescan($partner) === '')) {
					return TrashResult::DecisionChanged;
				}
			}
		} catch (\Throwable $e) {
			$this->logger->warning('The file a RAW leaves behind could not be checked', ['fileId' => $raw->getId(), 'exception' => $e]);
			return TrashResult::Failed;
		}
		return $partners === [] ? TrashResult::DecisionChanged : null;
	}

	/** @param ?array{string, string} $subfolders */
	private static function beside(File $raw, File $partner, ?array $subfolders): bool {
		$folder = $raw->getParent();
		$other = $partner->getParent();
		return $other->getId() === $folder->getId()
			|| ($subfolders !== null && PictureGroups::pairingFolder($other->getPath(), $subfolders) === PictureGroups::pairingFolder($folder->getPath(), $subfolders));
	}

	/**
	 * The rows of the picture's members by the file ids sent, null for a member without one.
	 * @param array<int, array{File, TrashResult}> $files
	 * @param non-empty-list<array{fileId: int, etag: string, permanent: bool}> $picture
	 * @param array<int, FileFlag> $rows
	 * @return list<?FileFlag>
	 */
	private static function memberRows(array $files, array $picture, array $rows): array {
		$members = array_filter($files, static fn (array $file): bool => !PhotoFiles::isSidecar($file[0]));
		return array_map(static fn (int $index): ?FileFlag => $rows[$picture[$index]['fileId']] ?? null, array_keys($members));
	}

	/**
	 * The names of the files that go into the trash bin rather than being deleted for good.
	 * @param array<int, array{File, TrashResult}> $files
	 * @return list<string>
	 */
	private static function namesToTrash(array $files): array {
		$toTrash = array_filter($files, static fn (array $file): bool => $file[1] === TrashResult::Trashed);
		return array_values(array_map(static fn (array $file): string => $file[0]->getName(), $toTrash));
	}

	/**
	 * Deletes the members, then the sidecars, and stops at the first failure.
	 * @param array<int, array{File, TrashResult}> $files each file with its result on success
	 * @return list<TrashResult> in the order of `$files`
	 */
	private function trashInOrder(IUser $user, array $files): array {
		$sidecars = array_filter($files, static fn (array $file): bool => PhotoFiles::isSidecar($file[0]));
		$results = array_fill_keys(array_keys($files), TrashResult::Skipped);
		foreach (array_diff_key($files, $sidecars) + $sidecars as $index => [$file, $done]) {
			$results[$index] = $this->deleteFile($user, $file, $done);
			if ($results[$index] !== $done) {
				break;
			}
		}
		return array_values($results);
	}

	/** The file's size for the statistics, 0 when it cannot be read, so the delete goes on. */
	private function size(File $file): int {
		try {
			return (int)$file->getSize();
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException $e) {
			// Statistics are best effort; the delete must not fail for them.
			$this->logger->warning('Could not read the size of a file to count it', ['fileId' => $file->getId(), 'exception' => $e]);
			return 0;
		}
	}

	/** Deletes the file, which the trash bin keeps unless `$done` is `Deleted`, and returns `$done` or the failure, audited once. */
	private function deleteFile(IUser $user, File $file, TrashResult $done): TrashResult {
		$fileId = $file->getId();
		$result = $done === TrashResult::Trashed ? $this->trashSpaced($user, $file, $fileId) : $this->tryDelete($user, $file, $fileId, $done);
		$this->audit->record($done === TrashResult::Deleted ? AuditAction::Delete : AuditAction::Trash, $user->getUID(), $fileId, $result->value);
		return $result;
	}

	/** The move to the trash bin, one delete of the user at a time; `Locked` when another request kept them for the whole wait (DELETE-001.25). */
	private function trashSpaced(IUser $user, File $file, int $fileId): TrashResult {
		try {
			return $this->spacing->trash($user->getUID(), $file, fn (): TrashResult => $this->tryDelete($user, $file, $fileId, TrashResult::Trashed));
		} catch (LockedException) {
			return TrashResult::Locked;
		}
	}

	/** The delete itself; one for good is logged without the path (DELETE-001.14). */
	private function tryDelete(IUser $user, File $file, int $fileId, TrashResult $done): TrashResult {
		try {
			$this->lockWait->run(self::LOCK_WAIT_SECONDS, $file->delete(...));
			if ($done === TrashResult::Deleted) {
				$this->logger->warning('A file was deleted permanently', ['fileId' => $fileId, 'user' => $user->getUID()]);
			} elseif (!$this->arrival->kept($fileId)) {
				$this->logger->error('Nextcloud deleted a file for good instead of moving it to the trash bin', ['fileId' => $fileId, 'user' => $user->getUID()]);
				return TrashResult::Failed;
			}
			return $done;
		} catch (NotPermittedException) {
			return TrashResult::NotPermitted;
		} catch (LockedException) {
			return TrashResult::Locked;
		} catch (NotFoundException) {
			return TrashResult::NotFound;
		} catch (GenericFileException|InvalidPathException|StorageNotAvailableException $e) {
			$this->logger->warning('A file could not be moved to the trash bin', ['fileId' => $fileId, 'exception' => $e]);
			return TrashResult::Failed;
		} catch (\Throwable $e) {
			// One file's failure must not lose the results of the others.
			$this->logger->error('A file could not be moved to the trash bin', ['fileId' => $fileId, 'exception' => $e]);
			return TrashResult::Failed;
		}
	}

	/**
	 * Like `check()`, but a file that cannot be read is `Failed` instead of an error for the whole request.
	 * @param array{fileId: int, etag: string, permanent: bool} $file
	 * @return array{File, TrashResult}|TrashResult
	 */
	private function checkSafely(IUser $user, Folder $userFolder, array $file): array|TrashResult {
		try {
			return $this->check($user, $userFolder, $file);
		} catch (LockedException) {
			return TrashResult::Locked;
		} catch (\Throwable $e) {
			$this->logger->warning('A file could not be checked for the trash bin', ['fileId' => $file['fileId'], 'exception' => $e]);
			return TrashResult::Failed;
		}
	}

	/**
	 * The file to delete with its result on success, or why it may not be deleted.
	 * @param array{fileId: int, etag: string, permanent: bool} $file
	 * @return array{File, TrashResult}|TrashResult
	 */
	private function check(IUser $user, Folder $userFolder, array $file): array|TrashResult {
		$node = $this->photos->listed($userFolder, $file['fileId']);
		if ($node === null) {
			return TrashResult::NotFound;
		}
		if ($node->getEtag() !== $file['etag']) {
			return TrashResult::Changed;
		}
		if (!$node->isDeletable()) {
			return TrashResult::NotPermitted;
		}
		$refusal = $this->trashBinGuard->refusal($user->getUID(), $node);
		if ($refusal === null) {
			return [$node, TrashResult::Trashed];
		}
		if (!$file['permanent'] || !$this->originals->permanentAllowed()) {
			return $refusal;
		}
		return $this->freshness->rescan($node) === $file['etag'] ? [$node, TrashResult::Deleted] : TrashResult::Changed;
	}

	/**
	 * @param array<array-key, mixed> $pictures
	 * @return list<non-empty-list<array{fileId: int, etag: string, permanent: bool}>>
	 * @throws InvalidRequestException
	 */
	private function parse(array $pictures): array {
		if (!array_is_list($pictures)) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must be a list');
		}
		$fileIds = [];
		$parsed = [];
		foreach ($pictures as $picture) {
			if (!is_array($picture) || $picture === [] || !array_is_list($picture)) {
				throw InvalidRequestException::because(Reason::NotAList, 'Each picture must be a non-empty list of files');
			}
			$files = [];
			/** @var mixed $file */
			foreach ($picture as $file) {
				$fileId = is_array($file) ? $file['fileId'] ?? null : null;
				$etag = is_array($file) ? $file['etag'] ?? null : null;
				$permanent = is_array($file) ? $file['permanent'] ?? false : false;
				if (!is_int($fileId) || $fileId < 1 || !is_string($etag) || $etag === '' || !is_bool($permanent)) {
					throw InvalidRequestException::because(Reason::BadValue, 'Each file must have a positive fileId, an etag and at most a boolean permanent');
				}
				$fileIds[] = $fileId;
				$files[] = ['fileId' => $fileId, 'etag' => $etag, 'permanent' => $permanent];
			}
			$parsed[] = $files;
		}
		FileIds::eachOnce($fileIds);
		if (count($fileIds) > Limits::REQUEST_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::REQUEST_FILES . ' files');
		}
		/** @var list<non-empty-list<array{fileId: int, etag: string, permanent: bool}>> $parsed */
		return $parsed;
	}
}
