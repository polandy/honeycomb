<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/**
 * The files of one picture as a copy lists them, its lead first (DUPLICATES-002).
 * @psalm-import-type CopyFile from DuplicateCopy
 * @psalm-type LibraryFile = array{fileId: int, parent: int, name: string, size: int, etag: string, folder: string}
 */
final class CopyDrafts {
	/**
	 * A copy's files, the lead first: the rendered file, else the RAW; then the other photo files and the sidecars.
	 * @param array{members: list<int>, sidecars: list<int>} $picture
	 * @param array<int, LibraryFile> $files
	 * @return list<CopyFile>
	 */
	public static function of(array $picture, array $files, PairingExtensions $extensions): array {
		$photos = [];
		foreach ($picture['members'] as $fileId) {
			$role = $extensions->roleOf(pathinfo($files[$fileId]['name'], PATHINFO_EXTENSION)) === DuplicateCopy::RAW ? DuplicateCopy::RAW : DuplicateCopy::RENDERED;
			$photos[] = self::file($files[$fileId], $role);
		}
		usort($photos, static fn (array $a, array $b): int => [$a['role'] === DuplicateCopy::RAW, $a['fileId']] <=> [$b['role'] === DuplicateCopy::RAW, $b['fileId']]);
		$sidecars = $picture['sidecars'];
		sort($sidecars);
		return [...$photos, ...array_map(static fn (int $fileId): array => self::file($files[$fileId], DuplicateCopy::SIDECAR), $sidecars)];
	}

	/**
	 * @param LibraryFile $file
	 * @return CopyFile
	 */
	private static function file(array $file, string $role): array {
		return ['fileId' => $file['fileId'], 'name' => $file['name'], 'size' => $file['size'], 'etag' => $file['etag'], 'role' => $role];
	}
}
