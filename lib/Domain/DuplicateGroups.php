<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Joins linked copies into duplicate groups, each with its tier, status and keeper (DUPLICATES-002). */
final class DuplicateGroups {
	public const string FLAGS_DISAGREE = 'flags-disagree';
	public const string NO_RULE = 'no-rule';
	public const string NO_CAPTURE_TIME = 'no-capture-time';
	public const string BURST_FRAMES = 'burst-frames';
	public const string OTHER_LARGER = 'other-larger';
	public const string RAW_DIFFERS = 'raw-differs';

	/**
	 * The groups among `$copies`, the most saved bytes first, those without a keeper last.
	 * @param list<DuplicateCopy> $copies each of another lead
	 * @return list<DuplicateGroup>
	 */
	public static function of(array $copies, FolderRules $rules = new FolderRules()): array {
		usort($copies, static fn (DuplicateCopy $a, DuplicateCopy $b): int => $a->lead <=> $b->lead);
		$parent = array_keys($copies);
		$find = static function (int $index) use (&$parent): int {
			while ($parent[$index] !== $index) {
				$parent[$index] = $parent[$parent[$index]];
				$index = $parent[$index];
			}
			return $index;
		};
		foreach (DuplicateLinks::of($copies) as [$a, $b]) {
			$parent[max($find($a), $find($b))] = min($find($a), $find($b));
		}
		$members = [];
		foreach (array_keys($copies) as $index) {
			$members[$find($index)][] = $copies[$index];
		}
		$groups = array_map(static fn (array $group): DuplicateGroup => self::group($group, $rules), array_values(array_filter($members, static fn (array $group): bool => count($group) > 1)));
		usort($groups, static fn (DuplicateGroup $a, DuplicateGroup $b): int => [$a->savedBytes === null, -($a->savedBytes ?? 0), $a->copies[0]->lead] <=> [$b->savedBytes === null, -($b->savedBytes ?? 0), $b->copies[0]->lead]);
		return $groups;
	}

	/**
	 * @param non-empty-list<DuplicateCopy> $copies in lead order
	 */
	private static function group(array $copies, FolderRules $rules): DuplicateGroup {
		$flags = array_map(static fn (DuplicateCopy $copy): ?Flag => $copy->facts->flag, $copies);
		[$keeper, $rule] = KeeperRules::suggest($copies, $rules);
		$overridden = false;
		if (!$rules->isEmpty()) {
			$free = KeeperRules::suggest($copies, new FolderRules());
			$overridden = $free[0] !== $keeper && KeeperRules::isSmaller($copies[$keeper], $copies);
			[$keeper, $rule] = $overridden ? $free : [$keeper, $rule];
		}
		$locked = array_keys(array_filter($copies, static fn (DuplicateCopy $copy): bool => $rules->isLocked($copy->folder)));
		$removed = array_filter($copies, static fn (DuplicateCopy $copy, int $index): bool => $index !== $keeper && !in_array($index, $locked, true), ARRAY_FILTER_USE_BOTH);
		$held = array_filter($removed, static fn (DuplicateCopy $copy): bool => !$copies[$keeper]->holdsBesides($copy)) === [];
		$hashes = array_unique(array_map(static fn (DuplicateCopy $copy): string => $copy->sha256 ?? '', $copies));
		$tier = $held && count($hashes) === 1 && $hashes[0] !== '' ? DuplicateTier::Exact : DuplicateTier::Same;
		$status = DuplicateStatus::Clear;
		$reason = null;
		if (in_array(Flag::Picked, $flags, true) && in_array(Flag::Rejected, $flags, true)) {
			[$status, $reason] = [DuplicateStatus::Decide, self::FLAGS_DISAGREE];
		} elseif ($tier === DuplicateTier::Same && self::holdsBurstFrames($copies)) {
			[$status, $reason] = [DuplicateStatus::Decide, self::BURST_FRAMES];
		} elseif ($tier === DuplicateTier::Same && $rule === KeeperRule::Oldest) {
			[$status, $reason] = [DuplicateStatus::Decide, $held ? self::NO_RULE : self::RAW_DIFFERS];
		} elseif ($overridden || KeeperRules::isSmaller($copies[$keeper], $copies)) {
			[$status, $reason] = [DuplicateStatus::Check, self::OTHER_LARGER];
		} elseif (!$held) {
			[$status, $reason] = [DuplicateStatus::Check, self::RAW_DIFFERS];
		} elseif ($tier === DuplicateTier::Same && in_array(null, array_map(static fn (DuplicateCopy $copy): ?int => $copy->facts->captureTime, $copies), true)) {
			[$status, $reason] = [DuplicateStatus::Check, self::NO_CAPTURE_TIME];
		}
		if ($status === DuplicateStatus::Decide) {
			[$keeper, $rule] = [null, null];
		}
		$saved = $keeper === null ? null : array_sum(array_map(static fn (DuplicateCopy $copy): int => $copy->bytes(), $removed));
		return new DuplicateGroup(self::fingerprint($copies), $tier, $status, $reason, $copies, $keeper, $rule, $saved, $locked);
	}

	/**
	 * Whether two copies of other content hashes are burst frames, joined through a third copy.
	 * @param list<DuplicateCopy> $copies
	 */
	private static function holdsBurstFrames(array $copies): bool {
		foreach ($copies as $i => $a) {
			foreach (array_slice($copies, $i + 1) as $b) {
				if (($a->sha256 === null || $a->sha256 !== $b->sha256) && BurstFrames::apart($a, $b)) {
					return true;
				}
			}
		}
		return false;
	}

	/** @param list<DuplicateCopy> $copies */
	private static function fingerprint(array $copies): string {
		$files = array_merge(...array_map(static fn (DuplicateCopy $copy): array => $copy->files, $copies));
		usort($files, static fn (array $a, array $b): int => $a['fileId'] <=> $b['fileId']);
		return hash('sha256', implode(',', array_map(static fn (array $file): string => $file['fileId'] . ':' . $file['etag'], $files)));
	}
}
