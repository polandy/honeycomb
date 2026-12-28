<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureGroups;

/** Picks the few pictures of a folder that stand for it on the *Folders* screen (FOLDERS-005.18). */
final class FolderPreviews {
	/** How many pictures stand for a folder. */
	public const int COUNT = 3;
	/** How many sidecars a preview names, which bounds the stored column. */
	public const int SIDECARS = 4;

	/**
	 * The rendered file (a RAW alone: the RAW, shown by its embedded JPEG) of up to `COUNT` pictures, spread over the folder's capture time order (names for pictures without one, last).
	 * @param list<array{fileId: int, name: string, size?: int, mtime: int, captureTime: ?int}> $files
	 * @param list<array{fileId: int, name: string}> $sidecars the folder's sidecars
	 * @return list<array{fileId: int, mtime: int, sidecarIds: list<int>}>
	 */
	public static function pick(array $files, PairingExtensions $extensions, array $sidecars = []): array {
		$candidates = [];
		$names = array_column($files, 'name');
		usort($sidecars, static fn (array $a, array $b): int => $a['fileId'] <=> $b['fileId']);
		foreach (PictureGroups::of([...$names, ...array_column($sidecars, 'name')], $extensions, null) as ['members' => $members, 'sidecars' => $owned]) {
			$shown = array_merge(self::withRole($members, $names, $extensions, 'rendered'), self::withRole($members, $names, $extensions, 'raw'));
			if ($shown === []) {
				continue;
			}
			$times = array_filter(array_map(static fn (int $index): ?int => $files[$index]['captureTime'], $members), static fn (?int $time): bool => $time !== null);
			$sidecarIds = array_map(static fn (int $key): int => $sidecars[$key - count($names)]['fileId'], array_slice($owned, 0, self::SIDECARS));
			$candidates[] = ['file' => $files[$shown[0]], 'sidecarIds' => $sidecarIds, 'time' => $times === [] ? PHP_INT_MAX : min($times)];
		}
		usort($candidates, static fn (array $a, array $b): int => [$a['time'], $a['file']['name']] <=> [$b['time'], $b['file']['name']]);
		$count = min(self::COUNT, count($candidates));
		$picked = [];
		for ($place = 0; $place < $count; $place++) {
			['file' => $file, 'sidecarIds' => $sidecarIds] = $candidates[$count === 1 ? 0 : intdiv($place * (count($candidates) - 1), $count - 1)];
			$picked[] = ['fileId' => $file['fileId'], 'mtime' => $file['mtime'], 'sidecarIds' => $sidecarIds];
		}
		return $picked;
	}

	/**
	 * @param list<int> $members
	 * @param list<string> $names
	 * @return list<int> the members of `$role`
	 */
	private static function withRole(array $members, array $names, PairingExtensions $extensions, string $role): array {
		return array_values(array_filter($members, static fn (int $index): bool => $extensions->roleOf(pathinfo($names[$index], PATHINFO_EXTENSION)) === $role));
	}
}
