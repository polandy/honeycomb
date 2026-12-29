<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateGroup;
use OCA\Honeycomb\Domain\DuplicateGroups;
use OCA\Honeycomb\Domain\DuplicatePage;
use OCA\Honeycomb\Domain\FolderRules;
use OCA\Honeycomb\Domain\KeptReason;
use PHPUnit\Framework\TestCase;

final class DuplicateGroupKeptTest extends TestCase {
	private const string SHA = '1111111111111111111111111111111111111111111111111111111111111111';

	/** Three exact copies of 10, 20 and 40 bytes in the folders A, B and C; the first is the keeper. */
	private static function group(FolderRules $rules = new FolderRules()): DuplicateGroup {
		$copy = static fn (int $lead, string $folder, int $size): DuplicateCopy => new DuplicateCopy($lead, $folder, [['fileId' => $lead, 'name' => 'a.jpg', 'size' => $size, 'etag' => 'e', 'role' => DuplicateCopy::RENDERED]], self::SHA);
		return DuplicateGroups::of([$copy(1, 'A', 10), $copy(2, 'B', 20), $copy(3, 'C', 40)], $rules)[0];
	}

	/** @return list<?string> */
	private static function reasons(DuplicateGroup $group): array {
		return array_column($group->jsonSerialize()['copies'], 'kept');
	}

	// spec: DUPLICATES-006.27
	public function testAKeptCopyNamesItsReasonAndSavesNothing(): void {
		$group = self::group()->withKept([2 => KeptReason::NotPermitted, 99 => KeptReason::TooLarge]);

		$this->assertSame([null, 'notPermitted', null], self::reasons($group));
		$this->assertSame(40, $group->savedBytes);
		$this->assertSame([0, 'clear'], [$group->keeper, $group->status->value]);
	}

	// spec: DUPLICATES-006.27
	public function testAKeptKeeperStaysTheKeeper(): void {
		$group = self::group()->withKept([1 => KeptReason::NoTrashBin]);

		$this->assertSame(['noTrashBin', null, null], self::reasons($group));
		$this->assertSame([0, 60], [$group->keeper, $group->savedBytes]);
	}

	// spec: DUPLICATES-006.27
	public function testALockedCopyStaysOutOfTheSavingToo(): void {
		$group = self::group(new FolderRules(locked: ['C' => true]))->withKept([2 => KeptReason::TooLarge]);

		$this->assertSame(0, $group->savedBytes);
		$this->assertSame([false, false, true], array_column($group->jsonSerialize()['copies'], 'locked'));
	}

	// spec: DUPLICATES-006.27
	public function testWithoutAReasonNothingChanges(): void {
		$this->assertSame(self::group()->jsonSerialize(), self::group()->withKept([])->jsonSerialize());
		$this->assertSame([null, null, null], self::reasons(self::group()));
	}

	// spec: DUPLICATES-006.27
	public function testAPageHandsItsCopiesOutAndTakesTheirReasons(): void {
		$page = DuplicatePage::of([self::group()], 0, 1);

		$this->assertSame([1, 2, 3], array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $page->copies()));
		$kept = $page->withKept([3 => KeptReason::NoTrashBin]);
		$this->assertSame([1, [null, null, 'noTrashBin']], [$kept->total, self::reasons($kept->groups[0])]);
		$this->assertSame([], DuplicatePage::of([self::group()], 1, 1)->copies());
	}
}
