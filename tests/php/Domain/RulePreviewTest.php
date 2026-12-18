<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\CopyFacts;
use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateGroups;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\FolderRules;
use OCA\Honeycomb\Domain\RulePreview;
use PHPUnit\Framework\TestCase;

final class RulePreviewTest extends TestCase {
	private const array EMPTY_MERGE = ['ratings' => 0, 'tagSets' => 0, 'flags' => 0, 'labels' => 0, 'keepRaw' => 0];

	// spec: DUPLICATES-007.10
	public function testCountsWhatTheRuleWouldDoAndTheMerge(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', 1),
			self::copy(11, 'B', 1, new CopyFacts(rating: 4, tags: ['Alps'])),
			self::copy(20, 'A', 2, new CopyFacts(flag: Flag::Picked)),
			self::copy(21, 'B', 2, new CopyFacts(flag: Flag::Rejected)),
			self::copy(30, 'A', 3),
			self::copy(31, 'B', 3, raw: true),
			self::copy(40, 'A', 4),
			self::copy(41, 'C', 4),
		], new FolderRules(pairs: [FolderRules::key('A', 'B') => 'A']));

		$preview = RulePreview::of($groups, 'A', 'B', 'A')->jsonSerialize();

		$this->assertSame([
			'groups' => 3, 'follow' => 1, 'decide' => 1, 'check' => 1,
			'reasons' => ['flags-disagree' => 1, 'other-larger' => 1],
			'merge' => ['ratings' => 1, 'tagSets' => 1, 'flags' => 0, 'labels' => 0, 'keepRaw' => 0],
		], $preview);
	}

	// spec: DUPLICATES-007.10
	public function testEveryMergeFieldIsCountedOncePerKeeperAndAKeeperElsewhereIsACheck(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', 1, new CopyFacts(rating: 5, colourLabel: ColourLabel::Red, tags: ['x'])),
			self::copy(11, 'B', 1, new CopyFacts(flag: Flag::Picked, keepRaw: true, rating: 2, colourLabel: ColourLabel::Blue, tags: ['x', 'y', 'z'])),
			self::copy(20, 'A', 2),
			self::copy(21, 'B', 2, new CopyFacts(colourLabel: ColourLabel::Green)),
			self::copy(30, 'A', 3),
			self::copy(31, 'B', 3),
			self::copy(32, 'C', 3, raw: true),
		], new FolderRules(pairs: [FolderRules::key('A', 'B') => 'A']));

		$preview = RulePreview::of($groups, 'B', 'A', 'A')->jsonSerialize();

		$this->assertSame(['groups' => 3, 'follow' => 2, 'decide' => 0, 'check' => 1], array_slice($preview, 0, 4));
		$this->assertSame(['other-folder' => 1], $preview['reasons']);
		$this->assertSame(['ratings' => 0, 'tagSets' => 1, 'flags' => 1, 'labels' => 1, 'keepRaw' => 1], $preview['merge']);
	}

	public function testAPairWithoutGroupsCountsNothing(): void {
		$this->assertSame(['groups' => 0, 'follow' => 0, 'decide' => 0, 'check' => 0, 'reasons' => [], 'merge' => self::EMPTY_MERGE], RulePreview::of([], 'A', 'B', 'A')->jsonSerialize());
	}

	/** A JPEG copy of the picture `$picture`, the same content as its other copies. */
	private static function copy(int $lead, string $folder, int $picture, ?CopyFacts $facts = null, bool $raw = false): DuplicateCopy {
		$files = [['fileId' => $lead, 'name' => "p$picture.jpg", 'size' => 100, 'etag' => "e$lead", 'role' => 'rendered']];
		if ($raw) {
			$files[] = ['fileId' => $lead + 1000, 'name' => "p$picture.cr3", 'size' => 100, 'etag' => 'r' . $lead, 'role' => 'raw'];
		}
		return new DuplicateCopy($lead, $folder, $files, str_repeat((string)$picture, 64), null, $facts ?? new CopyFacts());
	}
}
