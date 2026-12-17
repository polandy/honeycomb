<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/**
 * The pairs of a folder whose RAW *Remove RAWs* may take: one RAW and a rendered partner, no member rejected; a member marked *Keep RAW* keeps the pair's RAW (DELETE-006, ADR 0115).
 * @psalm-type RawPair = array{raw: int, rendered: int, sidecars: list<int>, keepRaw: bool, flag: Flag}
 */
final class RemovableRaws {
	private const string RAW = 'raw';
	private const string RENDERED = 'rendered';

	/**
	 * The pairs among `$paths` that are not rejected, each with its RAW, its first rendered member, its sidecars (keys of `$paths`) and whether a member keeps the RAW; RAW-only and rendered-only pictures are none.
	 * @param array<int, string> $paths
	 * @param array<int, ?FileFlag> $rows the row of each key of `$paths`, null for none
	 * @return list<RawPair>
	 */
	public static function pairs(array $paths, array $rows, PairingExtensions $extensions): array {
		$pairs = [];
		foreach (PictureGroups::of($paths, $extensions, null) as $picture) {
			$raws = array_values(array_filter($picture['members'], static fn (int $key): bool => self::role($paths[$key], $extensions) === self::RAW));
			$rendered = array_values(array_filter($picture['members'], static fn (int $key): bool => self::role($paths[$key], $extensions) === self::RENDERED));
			$memberRows = array_map(static fn (int $key): ?FileFlag => $rows[$key] ?? null, $picture['members']);
			if (count($raws) !== 1 || $rendered === [] || self::anyRejected($memberRows)) {
				continue;
			}
			$pairs[] = [
				'raw' => $raws[0],
				'rendered' => $rendered[0],
				'sidecars' => $picture['sidecars'],
				'keepRaw' => array_filter($memberRows, static fn (?FileFlag $row): bool => $row?->keepRaw === true) !== [],
				'flag' => ($rows[$rendered[0]] ?? null)?->flag ?? Flag::Unflagged,
			];
		}
		return $pairs;
	}

	/**
	 * How many RAWs of the pairs may go and their bytes: the pairs not marked *Keep RAW* (FOLDERS-005.33).
	 * @param array<int, string> $paths
	 * @param array<int, ?FileFlag> $rows
	 * @param array<int, int> $sizes the size of each key of `$paths`
	 * @return array{int, int}
	 */
	public static function count(array $paths, array $rows, array $sizes, PairingExtensions $extensions): array {
		$count = 0;
		$bytes = 0;
		foreach (self::pairs($paths, $rows, $extensions) as $pair) {
			if (!$pair['keepRaw']) {
				$count++;
				$bytes += $sizes[$pair['raw']] ?? 0;
			}
		}
		return [$count, $bytes];
	}

	private static function role(string $path, PairingExtensions $extensions): ?string {
		return $extensions->roleOf(pathinfo($path, PATHINFO_EXTENSION));
	}

	/** @param list<?FileFlag> $rows */
	private static function anyRejected(array $rows): bool {
		return array_filter($rows, static fn (?FileFlag $row): bool => $row?->flag === Flag::Rejected) !== [];
	}
}
