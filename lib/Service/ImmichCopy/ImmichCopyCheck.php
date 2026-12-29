<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\Folder;
use OCP\IUser;

/** What the target folder holds at each picture's new names, for the move summary before the copy (IMMICH-008.11). */
final class ImmichCopyCheck {
	/** The most pictures one check names. */
	public const int MAX_PICTURES = 500;
	private const string CHECKSUM = '/^[A-Za-z0-9+\/]{27}=$/';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private UserFolderResolver $folders,
		private CopyRecordStore $records,
	) {
	}

	/**
	 * Per picture of `pictures` below `target`: its state at its name, for a conflict the next suffix that is new or identical, and `before`, where a verified copy of it lies, unless identical (IMMICH-008.32); and whether the target takes new files.
	 * @return array{writable: bool, pictures: list<array{state: string, suffix: ?int, suffixState: ?string, before?: string}>}
	 * @throws InvalidRequestException
	 */
	public function check(IUser $user, Connection $connection, array $request): array {
		$target = RelativePath::fromFolderRequest($request['target'] ?? null)->value;
		$raw = $request['pictures'] ?? null;
		if (!is_array($raw) || !array_is_list($raw) || count($raw) > self::MAX_PICTURES) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must list at most ' . self::MAX_PICTURES);
		}
		$pictures = array_map(static fn (mixed $each): CopyPicture => CopyPicture::fromRequest($each, self::member(...)), $raw);
		$userFolder = $this->folders->userFolder($user);
		$assetIds = array_map(self::assetIds(...), $pictures);
		$records = $this->records->find($connection->user, $connection->id, array_merge(...$assetIds));
		$answers = [];
		foreach ($pictures as $index => $picture) {
			$path = trim($target . '/' . $picture->folder, '/');
			$node = $path === '' ? $userFolder : ($userFolder->nodeExists($path) ? $userFolder->get($path) : null);
			$folder = $node instanceof Folder ? $node : null;
			$state = CopyNames::state($folder, $picture, null);
			$free = $state === CopyState::Conflict ? CopyNames::free($folder, $picture, CopyNames::FIRST_SUFFIX) : null;
			$ids = $assetIds[$index];
			$copied = $state === CopyState::Identical || $ids === [] ? null : RecordedCopies::files($userFolder, $records, $ids);
			$answers[] = ['state' => $state->value, 'suffix' => $free[0] ?? null, 'suffixState' => $free === null ? null : $free[1]->value, ...($copied === null ? [] : ['before' => RecordedCopies::path($userFolder, $copied[0])])];
		}
		return ['writable' => $this->writable($userFolder, $target), 'pictures' => $answers];
	}

	/**
	 * The members' asset ids, none unless every member names one.
	 * @return list<string>
	 */
	private static function assetIds(CopyPicture $picture): array {
		$ids = array_values(array_filter(array_map(static fn (CopyMember $member): ?string => $member->assetId, $picture->members), is_string(...)));
		return count($ids) === count($picture->members) ? $ids : [];
	}

	/** Whether the target, or the nearest folder above it that exists, takes new files. */
	private function writable(Folder $userFolder, string $target): bool {
		$path = $target;
		while ($path !== '' && !$userFolder->nodeExists($path)) {
			$path = dirname($path) === '.' ? '' : dirname($path);
		}
		$node = $path === '' ? $userFolder : $userFolder->get($path);
		return $node instanceof Folder && $node->isCreatable();
	}

	/**
	 * A member of a check: its extension, the original's size, Immich's checksum and, to find an earlier copy, its asset id.
	 * @param array<array-key, mixed> $file
	 */
	private static function member(array $file, string $extension): CopyMember {
		$size = $file['size'] ?? null;
		$checksum = $file['checksum'] ?? null;
		if (!is_int($size) || $size < 0 || !is_string($checksum) || preg_match(self::CHECKSUM, $checksum) !== 1) {
			throw InvalidRequestException::because(Reason::BadValue, 'a member needs its size and checksum');
		}
		$assetId = $file['assetId'] ?? null;
		return new CopyMember($extension, $size, $checksum, $assetId === null ? null : ImmichCopyFacts::idsFromRequest([$assetId])[0]);
	}
}
