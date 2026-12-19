<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The kind of a folder from its own name, and its parent's for a trip (DUPLICATES-008). */
final class FolderKindDetector {
	/** Whole words per kind, in the order the first match wins. */
	private const array WORDS = [
		'backup' => ['backup', 'sicherung', 'dcim', 'camera', 'whatsapp', 'instantupload'],
		'export' => ['export', 'web'],
		'import' => ['import', 'unsortiert', 'inbox'],
	];
	private const string TRIP_NAME = '/^\d{4}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?(?:(?:[ _]|-(?!\d)).*)?$/su';
	private const string MONTH_FOLDER = '/^(?:0[1-9]|1[0-2])(?:[ _-].*)?$/su';
	private const string CARD_DUMP = '/^\d{3}_?[A-Z][A-Z0-9]+$/u';
	private const string YEAR = '/^\d{4}$/';
	private const string WORD_BREAK = '/[^\p{L}\p{N}]+/u';

	/** The kind of the folder at `$path`, relative to the user's files. */
	public static function detect(string $path): FolderKind {
		$segments = array_values(array_filter(explode('/', $path), static fn (string $segment): bool => $segment !== ''));
		$name = $segments[count($segments) - 1] ?? '';
		$parent = $segments[count($segments) - 2] ?? '';
		$grandparent = $segments[count($segments) - 3] ?? '';
		if (SelectionFolderWords::isSlideshow($name)) {
			return FolderKind::Slideshow;
		}
		if (SelectionFolderWords::isSelection($name) || SelectionFolderWords::isBestOf($name)) {
			return FolderKind::Selection;
		}
		$underYear = preg_match(self::YEAR, $parent) === 1
			|| (preg_match(self::MONTH_FOLDER, $parent) === 1 && preg_match(self::YEAR, $grandparent) === 1);
		if ($underYear && preg_match(self::TRIP_NAME, $name) === 1) {
			return FolderKind::Trip;
		}
		if (preg_match(self::CARD_DUMP, $name) === 1) {
			return FolderKind::Backup;
		}
		$split = preg_split(self::WORD_BREAK, $name, -1, PREG_SPLIT_NO_EMPTY);
		$words = $split === false ? [] : array_map(mb_strtolower(...), $split);
		foreach (self::WORDS as $kind => $list) {
			if (array_intersect($words, $list) !== []) {
				return FolderKind::from($kind);
			}
		}
		return FolderKind::Other;
	}
}
