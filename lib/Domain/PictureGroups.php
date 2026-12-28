<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Groups the file paths of a listing into pictures as `src/logic/pairing.ts` does (LISTING-002), for the picture cap (ADR 0082). */
final class PictureGroups {
	private const string SIDECAR = 'xmp';
	/** Paths grouped at a time; a pairing folder is never split. */
	private const int BATCH = 5_000;

	/** darktable names a duplicate's sidecar `IMG_0001_01.NEF.xmp`. */
	private const string DARKTABLE_DUPLICATE = '/^(.+)_\d+(\.[^.]+)$/';

	/**
	 * The pictures among the paths, in the order of their first member: RAW before rendered, then the sidecars that found their owner.
	 * @param array<int, string> $paths
	 * @param ?array{string, string} $subfolders the RAW and the rendered subfolder names, null for the same folder
	 * @return list<array{members: list<int>, sidecars: list<int>}> the keys of `$paths`
	 */
	public static function of(array $paths, PairingExtensions $extensions, ?array $subfolders): array {
		/** @var array<string, list<int>> $keysByFolder */
		$keysByFolder = [];
		foreach ($paths as $key => $path) {
			$keysByFolder[self::pairingFolder(dirname($path), $subfolders)][] = $key;
		}
		$pictures = [];
		$batch = [];
		foreach ($keysByFolder as $keys) {
			foreach ($keys as $key) {
				$batch[$key] = $paths[$key];
			}
			if (count($batch) >= self::BATCH) {
				array_push($pictures, ...self::inFolders($batch, $extensions, $subfolders));
				$batch = [];
			}
		}
		array_push($pictures, ...self::inFolders($batch, $extensions, $subfolders));
		usort($pictures, static fn (array $a, array $b): int => $a['members'][0] <=> $b['members'][0]);
		return $pictures;
	}

	/**
	 * The pictures among the paths of whole pairing folders, a batch at a time so the working set of a huge listing stays small.
	 * @param array<int, string> $paths
	 * @param ?array{string, string} $subfolders
	 * @return list<array{members: list<int>, sidecars: list<int>}>
	 */
	private static function inFolders(array $paths, PairingExtensions $extensions, ?array $subfolders): array {
		$byBase = [];
		$sidecars = [];
		foreach ($paths as $key => $path) {
			$folder = self::pairingFolder(dirname($path), $subfolders);
			$extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));
			$role = $extensions->roleOf($extension);
			if ($role !== null && pathinfo($path, PATHINFO_FILENAME) !== '') {
				$byBase[$folder . '/' . $extensions->pairingBase(basename($path))][$role][] = $key;
			} elseif ($extension === self::SIDECAR) {
				$sidecars[$key] = [$folder, pathinfo($path, PATHINFO_FILENAME)];
			}
		}
		$groups = self::drafts($byBase);
		unset($byBase);
		$owner = self::owners($groups, $paths);
		/** @var array<int, list<int>> $owned */
		$owned = [];
		foreach ($sidecars as $key => [$folder, $stem]) {
			$index = $owner($folder, $stem);
			if ($index !== null) {
				$owned[$index][] = $key;
			}
		}
		return array_map(static fn (array $group, int $index): array => ['members' => $group['members'], 'sidecars' => $owned[$index] ?? []], $groups, array_keys($groups));
	}

	/** The folder a picture pairs in: the parent of a RAW or rendered subfolder. */
	public static function pairingFolder(string $folder, ?array $subfolders): string {
		$fold = static fn (string $name): string => mb_strtolower($name, 'UTF-8');
		return $subfolders !== null && in_array($fold(basename($folder)), array_map($fold, $subfolders), true) ? dirname($folder) : $folder;
	}

	/**
	 * One draft for a pair or a single; every member alone when a role has more than one.
	 * @param array<string, array<string, list<int>>> $byBase
	 * @return list<array{members: list<int>, ambiguous: bool, folder: string, base: string}>
	 */
	private static function drafts(array $byBase): array {
		$drafts = [];
		foreach ($byBase as $key => $roles) {
			$raws = $roles['raw'] ?? [];
			$rendered = $roles['rendered'] ?? [];
			$folder = dirname($key);
			$base = basename($key);
			if (count($raws) > 1 || count($rendered) > 1) {
				foreach ([...$raws, ...$rendered] as $member) {
					$drafts[] = ['members' => [$member], 'ambiguous' => true, 'folder' => $folder, 'base' => $base];
				}
			} else {
				$drafts[] = ['members' => [...$raws, ...$rendered], 'ambiguous' => false, 'folder' => $folder, 'base' => $base];
			}
		}
		usort($drafts, static fn (array $a, array $b): int => $a['members'][0] <=> $b['members'][0]);
		return $drafts;
	}

	/**
	 * Finds a sidecar's owner by member file name, the exact one before one ignoring case, darktable duplicate or shared base name.
	 * @param list<array{members: list<int>, ambiguous: bool, folder: string, base: string}> $drafts
	 * @param array<int, string> $paths
	 * @return \Closure(string, string): ?int
	 */
	private static function owners(array $drafts, array $paths): \Closure {
		$exact = [];
		$byName = [];
		$shared = [];
		foreach ($drafts as $index => $draft) {
			foreach ($draft['members'] as $member) {
				$name = basename($paths[$member]);
				$exact[$draft['folder'] . '/' . $name][] = $index;
				$byName[$draft['folder'] . '/' . mb_strtolower($name)][] = $index;
			}
			if (!$draft['ambiguous']) {
				$shared[$draft['folder'] . '/' . $draft['base']] = $index;
			}
		}
		/** @param ?list<int> $owners */
		$only = static fn (?array $owners): ?int => $owners !== null && count($owners) === 1 ? $owners[0] : null;
		$byMemberName = static fn (string $folder, string $name): ?int => $only($exact[$folder . '/' . $name] ?? null) ?? $only($byName[$folder . '/' . mb_strtolower($name)] ?? null);
		return static fn (string $folder, string $stem): ?int => $byMemberName($folder, $stem)
			?? $byMemberName($folder, (string)preg_replace(self::DARKTABLE_DUPLICATE, '$1$2', $stem))
			?? $shared[$folder . '/' . mb_strtolower($stem)] ?? null;
	}
}
