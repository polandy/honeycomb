<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Suggests the copy of a duplicate group to keep: the first rule that leaves one copy decides (DUPLICATES-002). */
final class KeeperRules {
	/** Names in EXIF `Software` that mark an editor's output, matched without case. */
	private const array EDITORS = [
		'photoshop', 'lightroom', 'gimp', 'darktable', 'rawtherapee', 'capture one', 'affinity', 'luminar',
		'dxo', 'snapseed', 'pixelmator', 'digikam', 'paint.net', 'irfanview', 'xnview', 'imagemagick',
	];
	/** Words of a file or folder name that mark an export. */
	private const array EXPORT_WORDS = ['export', 'exports', 'web'];

	/**
	 * The index of the suggested copy and the rule that left it alone; `Oldest` always leaves one.
	 * @param non-empty-list<DuplicateCopy> $copies
	 * @return array{int, KeeperRule}
	 */
	public static function suggest(array $copies, FolderRules $rules): array {
		$left = array_keys($copies);
		foreach (KeeperRule::cases() as $rule) {
			/** @var non-empty-array<int, list<int>> $scores */
			$scores = [];
			foreach ($left as $index) {
				$scores[$index] = self::score($rule, $copies[$index], $copies, $rules);
			}
			$best = max($scores);
			$left = array_keys(array_filter($scores, static fn (array $score): bool => $score === $best));
			if (count($left) === 1) {
				return [$left[0], $rule];
			}
		}
		throw new \LogicException('Two copies of a group share a lead');
	}

	/**
	 * Whether a copy looks like an export: an editor wrote it, its name or folder says so, or another copy has more pixels.
	 * @param list<DuplicateCopy> $copies the group
	 */
	public static function isExport(DuplicateCopy $copy, array $copies): bool {
		$software = strtolower($copy->facts->software ?? '');
		if ($software !== '' && array_filter(self::EDITORS, static fn (string $editor): bool => str_contains($software, $editor)) !== []) {
			return true;
		}
		$words = preg_split('/[^a-z0-9]+/', strtolower($copy->folder . '/' . $copy->files[0]['name'])) ?: [];
		if (array_intersect($words, self::EXPORT_WORDS) !== []) {
			return true;
		}
		$pixels = $copy->facts->pixels();
		return $pixels !== null && array_filter($copies, static fn (DuplicateCopy $other): bool => ($other->facts->pixels() ?? 0) > $pixels) !== [];
	}

	/**
	 * Whether another copy has more pixels than `$keeper`, or a RAW where `$keeper` has none.
	 * @param list<DuplicateCopy> $copies the group
	 */
	public static function isSmaller(DuplicateCopy $keeper, array $copies): bool {
		$pixels = $keeper->facts->pixels();
		foreach ($copies as $other) {
			$more = $pixels !== null && ($other->facts->pixels() ?? 0) > $pixels;
			if ($other !== $keeper && ($more || ($other->hasRaw() && !$keeper->hasRaw()))) {
				return true;
			}
		}
		return false;
	}

	/**
	 * A copy's score under one rule, the higher kept.
	 * @param list<DuplicateCopy> $copies
	 * @return list<int>
	 */
	private static function score(KeeperRule $rule, DuplicateCopy $copy, array $copies, FolderRules $rules): array {
		return match ($rule) {
			KeeperRule::Folder => [(int)(array_filter($copies, static fn (DuplicateCopy $other): bool => $rules->loses($copy->folder, $other->folder)) === [])],
			KeeperRule::Pair => [(int)$copy->hasRaw(), count($copy->photoIds())],
			KeeperRule::Original => [(int)!self::isExport($copy, $copies)],
			KeeperRule::Pixels => [$copy->facts->pixels() ?? 0],
			KeeperRule::Metadata => [$copy->facts->richness()],
			KeeperRule::Oldest => [-$copy->lead],
		};
	}
}
