<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DuplicateTier;
use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\FolderLocks;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCA\Honeycomb\Domain\Store\PairingLists;
use OCA\Honeycomb\Domain\Store\VersionHistories;
use OCA\Honeycomb\Service\Files\FolderPictures;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Support\UserLockKey;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IUser;
use OCP\Lock\LockedException;

/**
 * Moves the removed copies of duplicate groups into the trash bin once their keeper is checked again (DUPLICATES-006, ADR 0101).
 * @psalm-type DuplicateFile = array{fileId: int, etag: string}
 * @psalm-type DuplicateRemoval = array{tier: DuplicateTier, keeper: non-empty-list<DuplicateFile>, copies: non-empty-list<non-empty-list<DuplicateFile>>}
 */
final class DuplicateTrash {
	private const string LOCK_PREFIX = 'honeycomb/duplicate-trash/';

	public function __construct(
		private TrashService $trash,
		private UserPhotos $photos,
		private ContentHashStore $hashes,
		private OriginalsGuard $originals,
		private FolderKindStore $kinds,
		private FolderLocks $locks,
		private UserJobLock $lock,
		private VersionHistories $histories,
		private PairingLists $pairing,
	) {
	}

	/**
	 * Trashes each group's copies while its keeper is as listed, one cleanup of the user at a time (DUPLICATES-006.22), and reports every file by group, copy and file in the order sent.
	 * @param array<array-key, mixed> $groups
	 * @return list<list<list<array{fileId: int, result: TrashResult}>>>
	 * @throws InvalidRequestException for a malformed request, or `locked` for a copy in a selection or slideshow folder; nothing is touched
	 * @throws \OCA\Honeycomb\Service\Safety\OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws TrashBinDisabledException when deleting would not be restorable; nothing is touched
	 * @throws \OCP\DB\Exception when the hashes cannot be read; nothing is touched
	 */
	public function trash(IUser $user, array $groups): array {
		$groups = self::parse($groups);
		$this->originals->refuse();
		$userFolder = $this->photos->userFolder($user);
		$this->refuseLocked($user, $userFolder, $groups);
		try {
			return $this->lock->run(self::lockKey($user->getUID()), fn (): array => $this->trashChecked($user, $userFolder, $groups));
		} catch (LockedException) {
			return array_map(static fn (array $group): array => self::untouched($group, TrashResult::Locked), $groups);
		}
	}

	/**
	 * Checks each group's keeper and trashes its copies but the digiKam versions; runs under the user's lock, so no other cleanup trashes a keeper between its check and the move.
	 * @param list<DuplicateRemoval> $groups
	 * @return list<list<list<array{fileId: int, result: TrashResult}>>>
	 */
	private function trashChecked(IUser $user, Folder $userFolder, array $groups): array {
		$hashes = $this->hashes->find(array_merge(...array_map(self::fileIds(...), $groups)));
		$pictures = [];
		$stays = [];
		$folders = new FolderPictures($this->pairing->pairing($user->getUID()));
		foreach ($groups as $index => $group) {
			$reason = $this->keeperHolds($userFolder, $group, $hashes) ? null : TrashResult::KeeperChanged;
			$reason ??= $this->isVersion($userFolder, $group['keeper'], $folders) ? TrashResult::KeeperChanged : null;
			$stays[$index] = array_map(fn (array $copy): ?TrashResult => $reason ?? ($this->isVersion($userFolder, $copy, $folders) ? TrashResult::Version : null), $group['copies']);
			array_push($pictures, ...array_values(array_intersect_key($group['copies'], array_filter($stays[$index], is_null(...)))));
		}
		$results = $pictures === [] ? [] : $this->trash->trash($user, $pictures, duplicates: true);
		$answer = [];
		$next = 0;
		foreach ($groups as $index => $group) {
			$copies = [];
			foreach ($group['copies'] as $position => $copy) {
				$result = $stays[$index][$position];
				$copies[] = $result === null ? $results[$next++] : self::untouchedCopy($copy, $result);
			}
			$answer[] = $copies;
		}
		return $answer;
	}

	/**
	 * `$result` for every file of the group's copies.
	 * @param DuplicateRemoval $group
	 * @return list<list<array{fileId: int, result: TrashResult}>>
	 */
	private static function untouched(array $group, TrashResult $result): array {
		return array_map(static fn (array $copy): array => self::untouchedCopy($copy, $result), $group['copies']);
	}

	/**
	 * `$result` for every file of one copy.
	 * @param list<DuplicateFile> $copy
	 * @return list<array{fileId: int, result: TrashResult}>
	 */
	private static function untouchedCopy(array $copy, TrashResult $result): array {
		return array_map(static fn (array $file): array => ['fileId' => $file['fileId'], 'result' => $result], $copy);
	}

	/**
	 * Whether a file of the pictures the files belong to is a digiKam version of another photo, or cannot be read for it, as the files are now (DUPLICATES-006.28).
	 * @param list<DuplicateFile> $files
	 */
	private function isVersion(Folder $userFolder, array $files, FolderPictures $pictures): bool {
		$toRead = [];
		foreach ($files as ['fileId' => $fileId]) {
			$file = $this->photos->listed($userFolder, $fileId);
			foreach ($file === null ? [] : $pictures->of($file) as $member) {
				$toRead[$member->getId()] = $member;
			}
		}
		foreach ($toRead as $file) {
			if ($this->histories->fresh($file) !== null) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Refuses the request when a removed copy lies in a folder whose copies belong to *Selection folders* (DUPLICATES-006.12).
	 * @param list<DuplicateRemoval> $groups
	 * @throws InvalidRequestException with `locked`
	 * @throws \OCP\DB\Exception
	 */
	private function refuseLocked(IUser $user, Folder $userFolder, array $groups): void {
		$folders = [];
		foreach ($groups as $group) {
			foreach ($group['copies'] as $copy) {
				$parent = $this->photos->photo($userFolder, $copy[0]['fileId'])?->getParent();
				$path = $parent === null ? null : $userFolder->getRelativePath($parent->getPath());
				if ($parent !== null && $path !== null) {
					$folders[ltrim($path, '/')] = $parent->getId();
				}
			}
		}
		if ($folders !== [] && $this->locks->locked($user->getUID(), $folders, $this->kinds->overrides($user->getUID())) !== []) {
			throw InvalidRequestException::because(Reason::Locked, 'the copies of a selection or slideshow folder belong to Selection folders');
		}
	}

	/**
	 * Whether every keeper file is at its listed etag and, in an exact group, the leads still share one stored hash of those etags and every other removed photo file has an equal one among the keeper's files.
	 * @param DuplicateRemoval $group
	 * @param array<int, ContentHash> $hashes
	 */
	private function keeperHolds(Folder $userFolder, array $group, array $hashes): bool {
		foreach ($group['keeper'] as $file) {
			if ($this->photos->photo($userFolder, $file['fileId'])?->getEtag() !== $file['etag']) {
				return false;
			}
		}
		if ($group['tier'] !== DuplicateTier::Exact) {
			return true;
		}
		$keeper = $group['keeper'][0];
		$sha = self::hashOf($keeper, $hashes);
		$kept = array_filter(array_map(static fn (array $file): ?string => self::hashOf($file, $hashes), $group['keeper']), is_string(...));
		foreach ($group['copies'] as $copy) {
			if ($sha === null || self::hashOf($copy[0], $hashes) !== $sha) {
				return false;
			}
			foreach (array_slice($copy, 1) as $file) {
				if (!in_array(self::hashOf($file, $hashes), $kept, true) && $this->holdsPhoto($userFolder, $file['fileId'])) {
					return false;
				}
			}
		}
		return true;
	}

	/** Whether the file exists and is no sidecar. */
	private function holdsPhoto(Folder $userFolder, int $fileId): bool {
		$node = $userFolder->getFirstNodeById($fileId);
		return $node !== null && !($node instanceof File && PhotoFiles::isSidecar($node));
	}

	/**
	 * The stored hash of the file at its sent etag, or null.
	 * @param DuplicateFile $file
	 * @param array<int, ContentHash> $hashes
	 */
	private static function hashOf(array $file, array $hashes): ?string {
		$hash = $hashes[$file['fileId']] ?? null;
		return $hash !== null && $hash->etag === $file['etag'] ? $hash->sha256 : null;
	}

	/**
	 * The file ids of the keeper and the copies.
	 * @param DuplicateRemoval $group
	 * @return list<int>
	 */
	private static function fileIds(array $group): array {
		return array_column(array_merge($group['keeper'], ...$group['copies']), 'fileId');
	}

	/**
	 * @param array<array-key, mixed> $groups
	 * @return list<DuplicateRemoval>
	 * @throws InvalidRequestException
	 */
	private static function parse(array $groups): array {
		if (!array_is_list($groups)) {
			throw InvalidRequestException::because(Reason::NotAList, 'groups must be a list');
		}
		$parsed = [];
		$fileIds = [];
		/** @var mixed $group */
		foreach ($groups as $group) {
			$group = is_array($group) ? $group : [];
			$tier = isset($group['tier']) && is_string($group['tier']) ? DuplicateTier::tryFrom($group['tier']) : null;
			/** @var mixed $copyValues */
			$copyValues = $group['copies'] ?? null;
			if ($tier === null || !is_array($copyValues) || $copyValues === [] || !array_is_list($copyValues)) {
				throw InvalidRequestException::because(Reason::BadValue, 'Each group needs a tier, a keeper and copies');
			}
			$keeper = self::files($group['keeper'] ?? null);
			$copies = array_map(self::files(...), $copyValues);
			array_push($fileIds, ...array_column($keeper, 'fileId'), ...array_column(array_merge(...$copies), 'fileId'));
			$parsed[] = ['tier' => $tier, 'keeper' => $keeper, 'copies' => $copies];
		}
		FileIds::eachOnce($fileIds);
		if (count($fileIds) > Limits::REQUEST_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::REQUEST_FILES . ' files');
		}
		/** @var list<DuplicateRemoval> $parsed */
		return $parsed;
	}

	/**
	 * @return non-empty-list<DuplicateFile>
	 * @throws InvalidRequestException
	 */
	private static function files(mixed $files): array {
		if (!is_array($files) || $files === [] || !array_is_list($files)) {
			throw InvalidRequestException::because(Reason::BadValue, 'A keeper and each copy are a non-empty list of files');
		}
		$parsed = [];
		/** @var mixed $file */
		foreach ($files as $file) {
			$fileId = is_array($file) ? $file['fileId'] ?? null : null;
			$etag = is_array($file) ? $file['etag'] ?? null : null;
			if (!is_int($fileId) || $fileId < 1 || !is_string($etag) || $etag === '') {
				throw InvalidRequestException::because(Reason::BadValue, 'Each file must have a positive fileId and an etag');
			}
			$parsed[] = ['fileId' => $fileId, 'etag' => $etag];
		}
		return $parsed;
	}

	/** The lock a duplicate cleanup of the user holds from the keeper check to the last move. */
	public static function lockKey(string $userId): string {
		return UserLockKey::of(self::LOCK_PREFIX, $userId);
	}
}
