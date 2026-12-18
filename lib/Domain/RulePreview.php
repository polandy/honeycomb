<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/**
 * What a pair rule would do to the groups of its two folders: how many follow it, need a decision or a check, and the merge (DUPLICATES-007).
 * @psalm-type Merge = array{ratings: int, tagSets: int, flags: int, labels: int, keepRaw: int}
 */
final readonly class RulePreview implements \JsonSerializable {
	/** A clear group whose keeper lies in a third folder. */
	public const string OTHER_FOLDER = 'other-folder';

	/**
	 * @param array<string, int> $reasons the groups that do not follow, by reason
	 * @param Merge $merge the follow groups whose keeper the merge changes, by field
	 */
	private function __construct(
		private int $groups,
		private int $follow,
		private int $decide,
		private int $check,
		private array $reasons,
		private array $merge,
	) {
	}

	/**
	 * The preview of the groups with a copy in both `$one` and `$other`, the rule keeping `$keep`.
	 * @param list<DuplicateGroup> $groups computed with the rule in place
	 */
	public static function of(array $groups, string $one, string $other, string $keep): self {
		[$count, $follow, $decide, $check] = [0, 0, 0, 0];
		$reasons = [];
		$merge = ['ratings' => 0, 'tagSets' => 0, 'flags' => 0, 'labels' => 0, 'keepRaw' => 0];
		foreach ($groups as $group) {
			$folders = array_map(static fn (DuplicateCopy $copy): string => $copy->folder, $group->copies);
			if (!in_array($one, $folders, true) || !in_array($other, $folders, true)) {
				continue;
			}
			$count++;
			$keeper = $group->keeper === null ? null : $group->copies[$group->keeper];
			if ($group->status === DuplicateStatus::Decide) {
				$decide++;
			} elseif ($group->status === DuplicateStatus::Clear && $keeper?->folder === $keep) {
				$follow++;
				$merge = self::merge($merge, $keeper, $group->copies);
				continue;
			} else {
				$check++;
			}
			$reason = $group->reason ?? self::OTHER_FOLDER;
			$reasons[$reason] = ($reasons[$reason] ?? 0) + 1;
		}
		ksort($reasons);
		return new self($count, $follow, $decide, $check, $reasons, $merge);
	}

	/**
	 * Adds what the merge of DUPLICATES-006.1 changes in `$keeper` to the totals.
	 * @param Merge $merge
	 * @param list<DuplicateCopy> $copies
	 * @return Merge
	 */
	private static function merge(array $merge, DuplicateCopy $keeper, array $copies): array {
		$others = array_values(array_filter($copies, static fn (DuplicateCopy $copy): bool => $copy !== $keeper));
		$flags = array_map(static fn (DuplicateCopy $copy): ?Flag => $copy->facts->flag, $copies);
		[$picked, $rejected] = [in_array(Flag::Picked, $flags, true), in_array(Flag::Rejected, $flags, true)];
		$flag = $picked === $rejected ? null : ($picked ? Flag::Picked : Flag::Rejected);
		$rating = max(0, ...array_map(static fn (DuplicateCopy $copy): int => $copy->facts->rating ?? 0, $copies));
		$labelled = array_filter($others, static fn (DuplicateCopy $copy): bool => $copy->facts->colourLabel !== null) !== [];
		$tags = array_diff(array_merge(...array_map(static fn (DuplicateCopy $copy): array => $copy->facts->tags, $others)), $keeper->facts->tags);
		$merge['flags'] += (int)($flag !== null && $flag !== $keeper->facts->flag);
		$merge['keepRaw'] += (int)(!$keeper->facts->keepRaw && array_filter($others, static fn (DuplicateCopy $copy): bool => $copy->facts->keepRaw) !== []);
		$merge['ratings'] += (int)($rating > ($keeper->facts->rating ?? 0));
		$merge['labels'] += (int)($keeper->facts->colourLabel === null && $labelled);
		$merge['tagSets'] += (int)($tags !== []);
		return $merge;
	}

	/** @return array{groups: int, follow: int, decide: int, check: int, reasons: array<string, int>, merge: Merge} */
	#[\Override]
	public function jsonSerialize(): array {
		return ['groups' => $this->groups, 'follow' => $this->follow, 'decide' => $this->decide, 'check' => $this->check, 'reasons' => $this->reasons, 'merge' => $this->merge];
	}
}
