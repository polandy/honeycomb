<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Groups the paths of a listing into the units the picture cap keeps or leaves out whole: every file of one pairing folder and base name (LISTING-001.24). */
final class CutGroups {
	private const string SIDECAR = 'xmp';

	/**
	 * The groups among the paths: a sidecar with the picture that owns it, else with the photos of its base name, else alone.
	 * @param array<int, string> $paths
	 * @param ?array{string, string} $subfolders the RAW and the rendered subfolder names, null for the same folder
	 * @return list<array{keys: list<int>, pictures: int, folder: string, base: string}> the keys of `$paths` and the pictures among them
	 */
	public static function of(array $paths, PairingExtensions $extensions, ?array $subfolders): array {
		$groups = [];
		$owned = [];
		$pictures = PictureGroups::of($paths, $extensions, $subfolders);
		foreach ($pictures as $index => &$picture) {
			[$folder, $base] = self::place($paths[$picture['members'][0]], $subfolders);
			$id = $folder . '/' . $base;
			$groups[$id] ??= ['keys' => [], 'pictures' => 0, 'folder' => $folder, 'base' => $base];
			array_push($groups[$id]['keys'], ...$picture['members'], ...$picture['sidecars']);
			$groups[$id]['pictures']++;
			array_push($owned, ...$picture['sidecars']);
			unset($pictures[$index]);
		}
		unset($picture, $pictures);
		$owned = array_flip($owned);
		foreach ($paths as $key => $path) {
			if (isset($owned[$key]) || strtolower(pathinfo($path, PATHINFO_EXTENSION)) !== self::SIDECAR) {
				continue;
			}
			[$folder, $stem] = self::place($path, $subfolders);
			$base = isset($groups[$folder . '/' . $stem]) ? $stem : pathinfo($stem, PATHINFO_FILENAME);
			$id = $folder . '/' . $base;
			$groups[$id] ??= ['keys' => [], 'pictures' => 0, 'folder' => $folder, 'base' => $base];
			$groups[$id]['keys'][] = $key;
		}
		return array_values($groups);
	}

	/**
	 * The pairing folder and the lower-case name without its last extension.
	 * @param ?array{string, string} $subfolders
	 * @return array{string, string}
	 */
	private static function place(string $path, ?array $subfolders): array {
		return [PictureGroups::pairingFolder(dirname($path), $subfolders), strtolower(pathinfo($path, PATHINFO_FILENAME))];
	}
}
