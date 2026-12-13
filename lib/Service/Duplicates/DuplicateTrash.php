<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DuplicateTier;
use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCA\Honeycomb\Service\Trash\TrashService;
use OCP\IUser;

/**
 * Moves the removed copies of duplicate groups into the trash bin once their keeper is checked again (DUPLICATES-006, ADR 0101).
 * @psalm-type DuplicateFile = array{fileId: int, etag: string}
 * @psalm-type DuplicateRemoval = array{tier: DuplicateTier, keeper: non-empty-list<DuplicateFile>, copies: non-empty-list<non-empty-list<DuplicateFile>>}
 */
final class DuplicateTrash {
	public function __construct(
		private TrashService $trash,
		private UserPhotos $photos,
		private ContentHashStore $hashes,
		private OriginalsGuard $originals,
	) {
	}

	/**
	 * Trashes each group's copies while its keeper is as listed, and reports every file by group, copy and file in the order sent.
	 * @param array<array-key, mixed> $groups
	 * @return list<list<list<array{fileId: int, result: TrashResult}>>>
	 * @throws InvalidRequestException for a malformed request; nothing is touched
	 * @throws \OCA\Honeycomb\Service\Safety\OriginalsProtectedException while the admin protects the originals; nothing is touched
	 * @throws \OCA\Honeycomb\Service\Trash\TrashBinDisabledException when deleting would not be restorable; nothing is touched
	 * @throws \OCP\DB\Exception when the hashes cannot be read; nothing is touched
	 */
	public function trash(IUser $user, array $groups): array {
		$groups = self::parse($groups);
		$this->originals->refuse();
		$keeperEtags = [];
		foreach ($groups as $group) {
			foreach ($group['keeper'] as $file) {
				$keeperEtags[$file['fileId']] = $file['etag'];
			}
		}
		$current = array_flip($this->photos->current($user, $keeperEtags));
		$hashes = $this->hashes->find(array_merge(...array_map(self::leads(...), $groups)));
		$pictures = [];
		$kept = [];
		foreach ($groups as $index => $group) {
			$kept[$index] = self::keeperHolds($group, $current, $hashes);
			if ($kept[$index]) {
				array_push($pictures, ...$group['copies']);
			}
		}
		$results = $pictures === [] ? [] : $this->trash->trash($user, $pictures);
		$answer = [];
		foreach ($groups as $index => $group) {
			$answer[] = $kept[$index]
				? array_splice($results, 0, count($group['copies']))
				: array_map(static fn (array $copy): array => array_map(static fn (array $file): array => ['fileId' => $file['fileId'], 'result' => TrashResult::KeeperChanged], $copy), $group['copies']);
		}
		return $answer;
	}

	/**
	 * Whether every keeper file is at its listed etag and, in an exact group, the leads still share one stored hash of those etags.
	 * @param DuplicateRemoval $group
	 * @param array<int, int> $current
	 * @param array<int, ContentHash> $hashes
	 */
	private static function keeperHolds(array $group, array $current, array $hashes): bool {
		foreach ($group['keeper'] as $file) {
			if (!isset($current[$file['fileId']])) {
				return false;
			}
		}
		if ($group['tier'] !== DuplicateTier::Exact) {
			return true;
		}
		$keeper = $group['keeper'][0];
		$sha = self::hashOf($keeper, $hashes);
		foreach ($group['copies'] as $copy) {
			if ($sha === null || self::hashOf($copy[0], $hashes) !== $sha) {
				return false;
			}
		}
		return true;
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
	 * The file ids of the group's leads: the keeper's and each copy's first file.
	 * @param DuplicateRemoval $group
	 * @return list<int>
	 */
	private static function leads(array $group): array {
		return [$group['keeper'][0]['fileId'], ...array_map(static fn (array $copy): int => $copy[0]['fileId'], $group['copies'])];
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
			$tier = is_array($group) && is_string($group['tier'] ?? null) ? DuplicateTier::tryFrom($group['tier']) : null;
			if (!is_array($group) || $tier === null || !is_array($group['copies'] ?? null) || $group['copies'] === [] || !array_is_list($group['copies'])) {
				throw InvalidRequestException::because(Reason::BadValue, 'Each group needs a tier, a keeper and copies');
			}
			$keeper = self::files($group['keeper'] ?? null);
			$copies = array_map(self::files(...), $group['copies']);
			array_push($fileIds, ...array_column($keeper, 'fileId'), ...array_column(array_merge(...$copies), 'fileId'));
			$parsed[] = ['tier' => $tier, 'keeper' => $keeper, 'copies' => $copies];
		}
		FileIds::eachOnce($fileIds);
		if (count($fileIds) > Limits::REQUEST_FILES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::REQUEST_FILES . ' files');
		}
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
}
