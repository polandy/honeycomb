<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;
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
	) {
	}

	/**
	 * Per picture of `pictures` below `target`: its state at its name and, for a conflict, the next suffix that is new or identical; and whether the target takes new files.
	 * @return array{writable: bool, pictures: list<array{state: string, suffix: ?int, suffixState: ?string}>}
	 * @throws InvalidRequestException
	 */
	public function check(IUser $user, array $request): array {
		$target = RelativePath::fromFolderRequest($request['target'] ?? null)->value;
		$raw = $request['pictures'] ?? null;
		if (!is_array($raw) || !array_is_list($raw) || count($raw) > self::MAX_PICTURES) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must list at most ' . self::MAX_PICTURES);
		}
		$pictures = array_map(static fn (mixed $each): CopyPicture => CopyPicture::fromRequest($each, self::member(...)), $raw);
		$userFolder = $this->folders->userFolder($user);
		$answers = [];
		foreach ($pictures as $picture) {
			$path = trim($target . '/' . $picture->folder, '/');
			$node = $path === '' ? $userFolder : ($userFolder->nodeExists($path) ? $userFolder->get($path) : null);
			$folder = $node instanceof Folder ? $node : null;
			$state = CopyNames::state($folder, $picture, null);
			$free = $state === CopyState::Conflict ? CopyNames::free($folder, $picture, CopyNames::FIRST_SUFFIX) : null;
			$answers[] = ['state' => $state->value, 'suffix' => $free[0] ?? null, 'suffixState' => $free === null ? null : $free[1]->value];
		}
		return ['writable' => $this->writable($userFolder, $target), 'pictures' => $answers];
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
	 * A member of a check: its extension, the original's size and Immich's checksum.
	 * @param array<array-key, mixed> $file
	 */
	private static function member(array $file, string $extension): CopyMember {
		$size = $file['size'] ?? null;
		$checksum = $file['checksum'] ?? null;
		if (!is_int($size) || $size < 0 || !is_string($checksum) || preg_match(self::CHECKSUM, $checksum) !== 1) {
			throw InvalidRequestException::because(Reason::BadValue, 'a member needs its size and checksum');
		}
		return new CopyMember($extension, $size, $checksum);
	}
}
