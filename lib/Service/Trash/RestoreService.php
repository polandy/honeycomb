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
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\TrashBinItems;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Brings whole pictures back from the user's trash bin, each checked whole first, and gives their members their decision again (DELETE-005.16–18, DELETE-006.13; ADR 0091). */
final class RestoreService {
	private const string SIDECAR = 'xmp';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private TrashBinItems $trash,
		private UserFolderResolver $folders,
		private FlagStore $flags,
		private OriginalsGuard $originals,
		private ITimeFactory $time,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Restores each picture whose files all pass the checks, in the order sent, and reports each file.
	 * @param array<array-key, mixed> $pictures lists of file ids, or `{files, keep}` for a RAW whose JPEG stayed
	 * @return list<list<array{fileId: int, result: RestoreResult}>>
	 * @throws InvalidRequestException for a malformed request; nothing is touched
	 * @throws OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws TrashBinDisabledException when the trash bin is off for the user; nothing is touched
	 * @throws \OCP\DB\Exception when the decisions cannot be written back
	 */
	public function restore(IUser $user, array $pictures): array {
		$this->originals->refuse();
		$pictures = self::parse($pictures);
		$items = self::newest($this->trash->find($user, array_merge(...array_column($pictures, 'files'))));
		$partners = $this->partnerFlags(array_merge(...array_column($pictures, 'keep')));
		$userFolder = $this->folders->userFolder($user);
		$results = [];
		$flags = [];
		foreach ($pictures as ['files' => $picture, 'keep' => $keep]) {
			$checked = array_map(fn (int $fileId): ?RestoreResult => $this->check($userFolder, $items[$fileId] ?? null), $picture);
			$results[] = array_filter($checked) !== []
				? self::answer($picture, array_map(static fn (?RestoreResult $result): RestoreResult => $result ?? RestoreResult::Skipped, $checked))
				: $this->restorePicture($user, $picture, $items, self::decisionOf($keep, $partners), $flags);
		}
		if ($flags !== []) {
			$this->flags->save($flags);
		}
		return $results;
	}

	/**
	 * Restores the files of a picture in order until one fails.
	 * @param non-empty-list<int> $picture
	 * @param array<int, TrashedFile> $items
	 * @param ?Flag $decision the flag the members get back, null for none
	 * @param list<FileFlag> $flags the rows of the restored members, added to
	 * @return list<array{fileId: int, result: RestoreResult}>
	 */
	private function restorePicture(IUser $user, array $picture, array $items, ?Flag $decision, array &$flags): array {
		$results = array_fill(0, count($picture), RestoreResult::Skipped);
		foreach ($picture as $index => $fileId) {
			$item = $items[$fileId];
			try {
				$this->trash->restore($user, $item);
			} catch (NotPermittedException) {
				$results[$index] = RestoreResult::NotPermitted;
				break;
			} catch (\Exception $e) {
				$this->logger->warning('Restoring a file from the trash bin failed', ['exception' => $e, 'fileId' => $fileId]);
				$results[$index] = RestoreResult::Failed;
				break;
			}
			$results[$index] = RestoreResult::Restored;
			if ($decision !== null && strtolower(pathinfo($item->originalPath, PATHINFO_EXTENSION)) !== self::SIDECAR) {
				$flags[] = new FileFlag($fileId, $decision, false, $this->time->getTime(), $user->getUID());
			}
		}
		return self::answer($picture, array_values($results));
	}

	/**
	 * The rows of the files that stayed beside a restored RAW, by file id.
	 * @param list<int> $fileIds
	 * @return array<int, FileFlag>
	 */
	private function partnerFlags(array $fileIds): array {
		$byId = [];
		foreach ($fileIds === [] ? [] : $this->flags->find($fileIds) as $flag) {
			$byId[$flag->fileId] = $flag;
		}
		return $byId;
	}

	/**
	 * A rejected picture comes back rejected; a RAW takes the flag of the JPEG that stayed, none without its row (DELETE-006.13).
	 * @param list<int> $keep
	 * @param array<int, FileFlag> $partners
	 */
	private static function decisionOf(array $keep, array $partners): ?Flag {
		if ($keep === []) {
			return Flag::Rejected;
		}
		foreach ($keep as $fileId) {
			if (isset($partners[$fileId])) {
				return $partners[$fileId]->flag;
			}
		}
		return null;
	}

	/** Why the item cannot come back to its original path, or null when it can. */
	private function check(Folder $userFolder, ?TrashedFile $item): ?RestoreResult {
		if ($item === null) {
			return RestoreResult::NotInTrash;
		}
		if (self::exists($userFolder, $item->originalPath)) {
			return RestoreResult::Conflict;
		}
		$parentPath = dirname($item->originalPath);
		try {
			$parent = $parentPath === '/' ? $userFolder : $userFolder->get($parentPath);
		} catch (NotFoundException) {
			return RestoreResult::FolderGone;
		}
		if (!$parent instanceof Folder) {
			return RestoreResult::FolderGone;
		}
		return ($parent->getPermissions() & Constants::PERMISSION_CREATE) === 0 ? RestoreResult::NotPermitted : null;
	}

	private static function exists(Folder $userFolder, string $path): bool {
		try {
			$userFolder->get($path);
			return true;
		} catch (NotFoundException) {
			return false;
		}
	}

	/**
	 * The newest item of each file id.
	 * @param list<TrashedFile> $items
	 * @return array<int, TrashedFile>
	 */
	private static function newest(array $items): array {
		$newest = [];
		foreach ($items as $item) {
			if (!isset($newest[$item->fileId]) || $item->deletedAt > $newest[$item->fileId]->deletedAt) {
				$newest[$item->fileId] = $item;
			}
		}
		return $newest;
	}

	/**
	 * @param list<int> $picture
	 * @param list<RestoreResult> $results
	 * @return list<array{fileId: int, result: RestoreResult}>
	 */
	private static function answer(array $picture, array $results): array {
		return array_map(static fn (int $fileId, RestoreResult $result): array => ['fileId' => $fileId, 'result' => $result], $picture, $results);
	}

	/**
	 * @param array<array-key, mixed> $pictures
	 * @return list<array{files: non-empty-list<int>, keep: list<int>}>
	 * @throws InvalidRequestException
	 */
	private static function parse(array $pictures): array {
		if (!array_is_list($pictures)) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must be a list');
		}
		$parsed = [];
		/** @var mixed $picture */
		foreach ($pictures as $picture) {
			$withKeep = is_array($picture) && !array_is_list($picture);
			$files = $withKeep ? ($picture['files'] ?? null) : $picture;
			$keep = $withKeep ? ($picture['keep'] ?? null) : [];
			if (!is_array($files) || $files === [] || !array_is_list($files) || !is_array($keep) || ($withKeep && $keep === []) || !array_is_list($keep)) {
				throw InvalidRequestException::because(Reason::NotAList, 'Each picture must be a non-empty list of file ids, or {files, keep} with both lists of file ids');
			}
			/** @var non-empty-list<int> $fileIds */
			$fileIds = FileIds::parse($files, Limits::REQUEST_FILES);
			$parsed[] = ['files' => $fileIds, 'keep' => FileIds::parse($keep, Limits::REQUEST_FILES)];
		}
		$fileIds = FileIds::eachOnce(array_merge(...array_column($parsed, 'files')));
		if (count($fileIds) > Limits::REQUEST_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::REQUEST_FILES . ' files');
		}
		return $parsed;
	}
}
