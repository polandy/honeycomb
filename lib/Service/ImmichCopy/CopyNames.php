<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;

/** Compares a picture's names with what its target folder holds; a copy never overwrites (IMMICH-008.10). */
final class CopyNames {
	/** The first collision suffix; the move's names count the same way (MOVE-003). */
	public const int FIRST_SUFFIX = 2;
	/** The highest suffix tried before a picture is refused. */
	public const int MAX_SUFFIX = 999;

	/** The state of the picture's names at the suffix in the folder; a folder that does not exist yet holds nothing. */
	public static function state(?Folder $folder, CopyPicture $picture, ?int $suffix): CopyState {
		if ($folder === null) {
			return CopyState::New;
		}
		$held = 0;
		$identical = true;
		foreach ($picture->members as $member) {
			$node = self::node($folder, $picture->fileName($member->extension, $suffix));
			$held += $node === null ? 0 : 1;
			$identical = $identical && $node instanceof File && self::isIdentical($node, $member);
		}
		if ($held === count($picture->members) && $identical) {
			return CopyState::Identical;
		}
		$sidecar = $picture->sidecar === null ? null : self::node($folder, $picture->fileName($picture->sidecar, $suffix));
		return $held === 0 && $sidecar === null ? CopyState::New : CopyState::Conflict;
	}

	/**
	 * The first suffix from `$from` on (none, 2, 3, …) where the names are new or identical, and that state; null when none is left.
	 * @return array{0: ?int, 1: CopyState}|null
	 */
	public static function free(?Folder $folder, CopyPicture $picture, ?int $from = null): ?array {
		for ($suffix = $from; $suffix === null || $suffix <= self::MAX_SUFFIX; $suffix = $suffix === null ? self::FIRST_SUFFIX : $suffix + 1) {
			$state = self::state($folder, $picture, $suffix);
			if ($state !== CopyState::Conflict) {
				return [$suffix, $state];
			}
		}
		return null;
	}

	/** Whether the file has the original's size and SHA-1. */
	public static function isIdentical(File $file, CopyMember $member): bool {
		return $file->getSize() === $member->size && base64_encode($file->hash('sha1', true)) === $member->checksum;
	}

	private static function node(Folder $folder, string $name): ?Node {
		try {
			return $folder->get($name);
		} catch (NotFoundException) {
			return null;
		}
	}
}
