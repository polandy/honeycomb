<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/**
 * Derives the folder pairs from the duplicate groups: every two folders that share a group (DUPLICATES-008, ADR 0119).
 * @psalm-type Tally = array{groups: int, saved: int, exact: int, same: int, decide: int, check: int, more: int, copies: array<string, int>, bytes: array<string, int>}
 */
final class FolderPairs {
	/**
	 * The pairs of `$library`, the most space to free first, then by the paths of their sides.
	 * @param array<int, FolderKind> $overrides the user's folder kinds by folder id
	 * @return list<FolderPair>
	 */
	public static function of(DuplicateLibrary $library, array $overrides): array {
		/** @var array<string, array{string, string}> $sides */
		$sides = [];
		/** @var array<string, Tally> $tallies */
		$tallies = [];
		foreach ($library->groups as $group) {
			$copies = [];
			$bytes = [];
			foreach ($group->copies as $copy) {
				$copies[$copy->folder] = ($copies[$copy->folder] ?? 0) + 1;
				$bytes[$copy->folder] = ($bytes[$copy->folder] ?? 0) + $copy->bytes();
			}
			$paths = array_map(strval(...), array_keys($copies));
			sort($paths, SORT_STRING);
			foreach ($paths as $i => $x) {
				foreach (array_slice($paths, $i + 1) as $y) {
					$key = $x . "\0" . $y;
					$sides[$key] = [$x, $y];
					$tallies[$key] = self::count($tallies[$key] ?? self::empty(), $group, count($paths) > 2, [$x => $copies[$x], $y => $copies[$y]], [$x => $bytes[$x], $y => $bytes[$y]]);
				}
			}
		}
		$pairs = [];
		foreach ($tallies as $key => $tally) {
			$pairs[] = self::pair($library, $overrides, $sides[$key], $tally);
		}
		usort($pairs, static fn (FolderPair $p, FolderPair $q): int => [$q->savedBytes, $p->a->path, $p->b->path] <=> [$p->savedBytes, $q->a->path, $q->b->path]);
		return $pairs;
	}

	/** @return Tally */
	private static function empty(): array {
		return ['groups' => 0, 'saved' => 0, 'exact' => 0, 'same' => 0, 'decide' => 0, 'check' => 0, 'more' => 0, 'copies' => [], 'bytes' => []];
	}

	/**
	 * Adds one group to a pair's tally.
	 * @param Tally $tally
	 * @param array<string, int> $copies the group's copies on each side
	 * @param non-empty-array<string, int> $bytes the group's bytes on each side
	 * @return Tally
	 */
	private static function count(array $tally, DuplicateGroup $group, bool $more, array $copies, array $bytes): array {
		$tally['groups']++;
		$tally['saved'] += min($bytes);
		$tally[$group->tier === DuplicateTier::Exact ? 'exact' : 'same']++;
		if ($group->status !== DuplicateStatus::Clear) {
			$tally[$group->status->value]++;
		}
		$tally['more'] += $more ? 1 : 0;
		foreach ($copies as $path => $count) {
			$tally['copies'][$path] = ($tally['copies'][$path] ?? 0) + $count;
			$tally['bytes'][$path] = ($tally['bytes'][$path] ?? 0) + $bytes[$path];
		}
		return $tally;
	}

	/**
	 * @param array<int, FolderKind> $overrides
	 * @param array{string, string} $paths
	 * @param Tally $tally
	 */
	private static function pair(DuplicateLibrary $library, array $overrides, array $paths, array $tally): FolderPair {
		[$x, $y] = array_map(static function (string $path) use ($library, $overrides, $tally): FolderPairSide {
			$folderId = $library->folders[$path] ?? 0;
			$override = $overrides[$folderId] ?? null;
			return new FolderPairSide($folderId, $path, $override ?? FolderKindDetector::detect($path), $override !== null, $library->pictures[$path] ?? 0, $tally['copies'][$path] ?? 0, $tally['bytes'][$path] ?? 0, $library->rules->isLocked($path));
		}, $paths);
		[$a, $b] = $y->precedes($x) ? [$y, $x] : [$x, $y];
		$kept = $library->rules->kept($a->path, $b->path);
		$keep = $kept === null ? null : ($kept === $a->path ? 'a' : 'b');
		return new FolderPair($a, $b, $tally['groups'], $tally['saved'], ['exact' => $tally['exact'], 'same' => $tally['same']], $tally['decide'], $tally['check'], $tally['more'], $keep);
	}
}
