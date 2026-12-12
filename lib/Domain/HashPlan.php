<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Which photo files of a library root each hashing phase takes, in file id order (ADR 0097). */
final class HashPlan {
	private const string RAW = 'raw';

	/**
	 * The file ids `$phase` hashes among `$files`.
	 * @param list<array{fileId: int, parent: int, name: string, size: int, etag: string}> $files
	 * @return list<int>
	 */
	public static function of(HashPhase $phase, array $files, PairingExtensions $extensions): array {
		$ids = match ($phase) {
			HashPhase::Content => self::sizeCollisions($files),
			HashPhase::Rendered => self::rendered($files, $extensions),
			HashPhase::Raw => self::rawOnly($files, $extensions),
		};
		sort($ids);
		return $ids;
	}

	/**
	 * @param list<array{fileId: int, parent: int, name: string, size: int, etag: string}> $files
	 * @return list<int>
	 */
	private static function sizeCollisions(array $files): array {
		$counts = array_count_values(array_column($files, 'size'));
		return array_values(array_map(static fn (array $file): int => $file['fileId'], array_filter($files, static fn (array $file): bool => $counts[$file['size']] > 1)));
	}

	/**
	 * Every photo that is not a RAW: an image of an unlisted extension counts as rendered.
	 * @param list<array{fileId: int, parent: int, name: string, size: int, etag: string}> $files
	 * @return list<int>
	 */
	private static function rendered(array $files, PairingExtensions $extensions): array {
		return array_values(array_map(static fn (array $file): int => $file['fileId'], array_filter($files, static fn (array $file): bool => !self::isRaw($file['name'], $extensions))));
	}

	/**
	 * @param list<array{fileId: int, parent: int, name: string, size: int, etag: string}> $files
	 * @return list<int>
	 */
	private static function rawOnly(array $files, PairingExtensions $extensions): array {
		$renderedStems = [];
		foreach ($files as $file) {
			if (!self::isRaw($file['name'], $extensions)) {
				$renderedStems[$file['parent'] . '/' . self::stem($file['name'])] = true;
			}
		}
		$ids = [];
		foreach ($files as $file) {
			if (self::isRaw($file['name'], $extensions) && !isset($renderedStems[$file['parent'] . '/' . self::stem($file['name'])])) {
				$ids[] = $file['fileId'];
			}
		}
		return $ids;
	}

	private static function isRaw(string $name, PairingExtensions $extensions): bool {
		return $extensions->roleOf(pathinfo($name, PATHINFO_EXTENSION)) === self::RAW;
	}

	/** The name without its last extension, lower case. */
	private static function stem(string $name): string {
		return mb_strtolower(pathinfo($name, PATHINFO_FILENAME));
	}
}
