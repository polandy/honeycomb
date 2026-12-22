<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Counts the pictures and orphaned sidecars among the file names of one folder (LISTING-003, pairing as LISTING-002). */
final class PictureTally {
	/**
	 * A file in neither pairing list is no picture, but still owns its sidecars.
	 * @param list<string> $photos
	 * @param list<string> $videos
	 * @param list<string> $sidecars
	 * @return array{pictures: int, orphans: int}
	 */
	public static function of(array $photos, array $videos, array $sidecars, PairingExtensions $extensions): array {
		return ['pictures' => count(self::pictures([...$photos, ...$videos], $extensions)), 'orphans' => count(OrphanedSidecarRule::orphanNames([...$photos, ...$videos], $sidecars))];
	}

	/**
	 * The pictures among the photo names as their members' keys: a RAW and a rendered file of one base name are one, any other photo is one by itself.
	 * @template K of array-key
	 * @param array<K, string> $names
	 * @return list<list<K>>
	 */
	public static function pictures(array $names, PairingExtensions $extensions): array {
		$byBase = [];
		foreach ($names as $key => $name) {
			$role = $extensions->roleOf(pathinfo($name, PATHINFO_EXTENSION));
			$base = $extensions->pairingBase($name);
			if ($role !== null && pathinfo($name, PATHINFO_FILENAME) !== '') {
				$byBase[$base][$role][] = $key;
			}
		}
		$pictures = [];
		foreach ($byBase as $roles) {
			$raws = $roles['raw'] ?? [];
			$rendered = $roles['rendered'] ?? [];
			if (count($raws) === 1 && count($rendered) === 1) {
				$pictures[] = [$rendered[0], $raws[0]];
				continue;
			}
			foreach ([...$rendered, ...$raws] as $key) {
				$pictures[] = [$key];
			}
		}
		return $pictures;
	}
}
