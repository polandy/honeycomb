<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\CopyFacts;
use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateGroup;
use OCA\Honeycomb\Domain\DuplicateGroups;
use OCA\Honeycomb\Domain\DuplicateStatus;
use OCA\Honeycomb\Domain\DuplicateTier;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\FolderRules;
use OCA\Honeycomb\Domain\KeeperRule;
use PHPUnit\Framework\TestCase;

final class DuplicateGroupsTest extends TestCase {
	private const string HASH = 'a5a5a5a5a5a5a5a5';
	private const string SHA = '1111111111111111111111111111111111111111111111111111111111111111';
	private const int TIME = 1_700_000_000;

	// spec: DUPLICATES-002.1
	public function testCopiesWithTheSameContentHashFormAnExactGroup(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'Photos/a', sha: self::SHA),
			self::copy(20, 'Backup', sha: self::SHA),
			self::copy(30, 'Other', sha: str_repeat('2', 64)),
		]);

		$this->assertCount(1, $groups);
		$this->assertSame(DuplicateTier::Exact, $groups[0]->tier);
		$this->assertSame([10, 20], self::leads($groups[0]));
		$this->assertSame(hash('sha256', '10:e10,20:e20'), $groups[0]->id);
	}

	// spec: DUPLICATES-002.2
	public function testTheSameImagePassesTheGatesAndANearDuplicateDoesNot(): void {
		$same = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::flip(6))]);
		$this->assertCount(1, $same);
		$this->assertSame(DuplicateTier::Same, $same[0]->tier);

		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::flip(7))]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::HASH, facts: self::facts(time: self::TIME + 1))]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::HASH, facts: self::facts(camera: 'Nikon Z6'))]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::HASH, facts: self::facts(width: 6000, height: 3940))]));
	}

	// spec: DUPLICATES-002.11
	public function testTwoFramesOfOneSecondWithAnotherCounterAreNoDuplicates(): void {
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, name: 'DSCF0495'), self::copy(20, 'A', visual: self::HASH, name: 'DSCF0496')]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, name: 'IMG_0_BURST20261110100000'), self::copy(20, 'A', visual: self::HASH, name: 'img_2_BURST20261110100000')]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, name: '_DSC1234'), self::copy(20, 'B', visual: self::flip(2), facts: self::facts(time: null), name: '_DSC1235')]));
	}

	// spec: DUPLICATES-002.11
	public function testACounterAnywhereInTheNameTellsFramesApart(): void {
		$renamed = '20241201-1345-33_familien-fotoshooting_dscf';
		$pairs = [
			[$renamed . '1530', $renamed . '1531'],
			['DSCF1530', $renamed . '1531'],
			['XT2A1082', 'XT2A1083'],
			['DSCF1530', 'DSCF1531'],
			['DSC01234', 'DSC01235'],
			['_MG_1234', '_MG_1235'],
			['Holiday IMG_1234 (1)', 'Holiday IMG_1235'],
		];
		foreach ($pairs as [$first, $second]) {
			$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, name: $first), self::copy(20, 'B', visual: self::flip(1), name: $second)]), "$first/$second");
		}
	}

	// spec: DUPLICATES-002.11
	public function testACopyWithTheSameCounterAnywhereInTheNameIsStillTheSameImage(): void {
		$pairs = [
			['DSCF1530', '20241201-1345-33_familien-fotoshooting_dscf1530'],
			['XT2A1082', 'xt2a1082 (1)'],
			['IMG_0495', 'Holiday_IMG_0495-Edit'],
		];
		foreach ($pairs as [$first, $second]) {
			$groups = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, name: $first), self::copy(20, 'Exports', visual: self::flip(1), name: $second)]);
			$this->assertCount(1, $groups, "$first/$second");
			$this->assertSame(DuplicateStatus::Clear, $groups[0]->status, "$first/$second");
		}
	}

	// spec: DUPLICATES-002.12
	public function testRenamedBurstFramesJoinedByAThirdCopyNeedADecision(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', visual: self::HASH, name: '20241201-1345-33_shooting_xt2a1082'),
			self::copy(20, 'A', visual: self::HASH, name: '20241201-1345-33_shooting_xt2a1083'),
			self::copy(30, 'Messenger', visual: self::flip(1), facts: self::facts(time: null, camera: null)),
		]);

		$this->assertCount(1, $groups);
		$this->assertSame(DuplicateStatus::Decide, $groups[0]->status);
		$this->assertSame('burst-frames', $groups[0]->reason);
	}

	// spec: DUPLICATES-002.11
	public function testTwoFramesOfOneSecondWithAnotherSubSecondAreNoDuplicates(): void {
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(subSec: '12')), self::copy(20, 'B', visual: self::HASH, facts: self::facts(subSec: '64'))]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(subSec: '5')), self::copy(20, 'B', visual: self::HASH, facts: self::facts(subSec: '51'))]));
	}

	// spec: DUPLICATES-002.11
	public function testAReExportWithTheSameCounterAndSubSecondIsStillTheSameImage(): void {
		$cases = [
			['DSCF0495', '12', 'DSCF0495', '12'],
			['DSCF0495', '5', 'dscf0495 (1)', '500'],
			['IMG_0495', '12', 'IMG_0495-Edit', null],
			['DSCF0495', null, '2026-11-10 Holiday', '12'],
			['DSCF0495', '12', 'Export_0496', '12'],
			['DSCF0495', '12', 'DSCF0495', ' 12 '],
		];
		foreach ($cases as [$first, $firstSub, $second, $secondSub]) {
			$groups = DuplicateGroups::of([
				self::copy(10, 'A', visual: self::HASH, facts: self::facts(subSec: $firstSub), name: $first),
				self::copy(20, 'Exports', visual: self::flip(1), facts: self::facts(subSec: $secondSub), name: $second),
			]);
			$this->assertCount(1, $groups, "$first/$second");
			$this->assertSame(DuplicateStatus::Clear, $groups[0]->status, "$first/$second");
		}
	}

	// spec: DUPLICATES-002.11
	public function testASubSecondThatIsNoNumberLeavesTheCheckOpen(): void {
		$this->assertCount(1, DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(subSec: '12')), self::copy(20, 'B', visual: self::HASH, facts: self::facts(subSec: 'ab'))]));
		$this->assertCount(1, DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(subSec: '12')), self::copy(20, 'B', visual: self::HASH, facts: self::facts(subSec: ''))]));
	}

	// spec: DUPLICATES-002.12
	public function testAGroupThatJoinsBurstFramesNeedsADecision(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', visual: self::HASH, facts: self::facts(subSec: '12'), name: 'DSCF0495'),
			self::copy(20, 'A', visual: self::HASH, facts: self::facts(subSec: '64'), name: 'DSCF0496'),
			self::copy(30, 'Messenger', visual: self::flip(1), facts: self::facts(time: null, camera: null)),
		]);

		$this->assertCount(1, $groups);
		$this->assertSame([10, 20, 30], self::leads($groups[0]));
		$this->assertSame(DuplicateStatus::Decide, $groups[0]->status);
		$this->assertSame('burst-frames', $groups[0]->reason);
		$this->assertNull($groups[0]->keeper);
		$this->assertNull($groups[0]->savedBytes);
	}

	// spec: DUPLICATES-002.12
	public function testExactCopiesUnderAnotherCounterNeedNoDecision(): void {
		$groups = DuplicateGroups::of([self::copy(10, 'A', sha: self::SHA, name: 'DSCF0495'), self::copy(20, 'B', sha: self::SHA, name: 'DSCF0496')]);

		$this->assertSame(DuplicateTier::Exact, $groups[0]->tier);
		$this->assertSame(DuplicateStatus::Clear, $groups[0]->status);
	}

	public function testTheAspectGateIgnoresTheOrientationAndAcceptsOnePercent(): void {
		$this->assertCount(1, DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::HASH, facts: self::facts(width: 2000, height: 3000))]));
		$this->assertCount(1, DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::HASH, facts: self::facts(width: 6000, height: 3961))]));
		$this->assertCount(1, DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::HASH, facts: self::facts(width: null, height: null))]));
	}

	// spec: DUPLICATES-002.3
	public function testACopyWithoutCaptureTimeNeedsTwoBitsAndACheck(): void {
		$groups = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'Messenger', visual: self::flip(2), facts: self::facts(time: null, camera: null, width: 1600, height: 1067))]);

		$this->assertCount(1, $groups);
		$this->assertSame(DuplicateStatus::Check, $groups[0]->status);
		$this->assertSame('no-capture-time', $groups[0]->reason);
		$this->assertSame(0, $groups[0]->keeper);
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'Messenger', visual: self::flip(3), facts: self::facts(time: null))]));
	}

	// spec: DUPLICATES-002.4
	public function testLinkedCopiesFormOneGroup(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', sha: self::SHA, visual: self::HASH),
			self::copy(20, 'B', sha: self::SHA, visual: self::HASH),
			self::copy(30, 'C', visual: self::flip(4), facts: self::facts(width: 3000, height: 2000)),
			self::copy(40, 'D', visual: 'ffffffff00000000'),
		]);

		$this->assertCount(1, $groups);
		$this->assertSame(DuplicateTier::Same, $groups[0]->tier);
		$this->assertSame([10, 20, 30], self::leads($groups[0]));
	}

	// spec: DUPLICATES-002.5
	public function testTheKeeperRulesInOrder(): void {
		$priority = DuplicateGroups::of([
			self::copy(10, 'Backup', sha: self::SHA),
			self::copy(20, 'Photos/Originals/2024', sha: self::SHA),
		], new FolderRules(migrated: ['/Photos/Originals']));
		$this->assertSame([1, KeeperRule::Folder], [$priority[0]->keeper, $priority[0]->rule]);

		$pair = DuplicateGroups::of([self::copy(10, 'A', sha: self::SHA), self::copy(20, 'B', sha: self::SHA, raw: true)]);
		$this->assertSame([1, KeeperRule::Pair], [$pair[0]->keeper, $pair[0]->rule]);

		$software = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(software: 'Adobe Photoshop Lightroom Classic 13.0')), self::copy(20, 'B', visual: self::HASH)]);
		$this->assertSame([1, KeeperRule::Original], [$software[0]->keeper, $software[0]->rule]);

		$word = DuplicateGroups::of([self::copy(10, 'Exports/web', visual: self::HASH), self::copy(20, 'Photos', visual: self::HASH)]);
		$this->assertSame([1, KeeperRule::Original], [$word[0]->keeper, $word[0]->rule]);

		$smaller = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(width: 3000, height: 2000)), self::copy(20, 'B', visual: self::HASH)]);
		$this->assertSame([1, KeeperRule::Original], [$smaller[0]->keeper, $smaller[0]->rule]);
		$this->assertTrue($smaller[0]->jsonSerialize()['copies'][0]['export']);
		$this->assertFalse($smaller[0]->jsonSerialize()['copies'][1]['export']);

		$metadata = DuplicateGroups::of([self::copy(10, 'A', sha: self::SHA), self::copy(20, 'B', sha: self::SHA, facts: self::facts(rating: 3, tags: ['Alps']))]);
		$this->assertSame([1, KeeperRule::Metadata], [$metadata[0]->keeper, $metadata[0]->rule]);
	}

	/** @return array<string, array{list<DuplicateCopy>, KeeperRule}> */
	public static function rulesThatWouldKeepB(): array {
		return [
			'original' => [[self::copy(10, 'A', visual: self::HASH, facts: self::facts(software: 'Adobe Photoshop Lightroom Classic 13.0')), self::copy(20, 'B', visual: self::HASH)], KeeperRule::Original],
			'metadata' => [[self::copy(10, 'A', sha: self::SHA), self::copy(20, 'B', sha: self::SHA, facts: self::facts(rating: 3, tags: ['Alps']))], KeeperRule::Metadata],
			'oldest' => [[self::copy(20, 'A', sha: self::SHA), self::copy(10, 'B', sha: self::SHA)], KeeperRule::Oldest],
		];
	}

	/**
	 * @param list<DuplicateCopy> $copies
	 */
	// spec: DUPLICATES-002.15, DUPLICATES-007.7
	#[\PHPUnit\Framework\Attributes\DataProvider('rulesThatWouldKeepB')]
	public function testAPairRuleComesBeforeEveryOtherKeeperRule(array $copies, KeeperRule $without): void {
		$free = DuplicateGroups::of($copies);
		$this->assertSame(['B', $without], [$free[0]->copies[$free[0]->keeper ?? 0]->folder, $free[0]->rule]);

		$ruled = DuplicateGroups::of($copies, new FolderRules(pairs: [FolderRules::key('A', 'B') => 'A']));

		$this->assertSame(['A', KeeperRule::Folder, DuplicateStatus::Clear], [$ruled[0]->copies[$ruled[0]->keeper ?? 0]->folder, $ruled[0]->rule, $ruled[0]->status]);
		$decide = DuplicateGroups::of($copies, new FolderRules(pairs: [FolderRules::key('A', 'B') => null], migrated: ['A']));
		$this->assertSame(['B', $without], [$decide[0]->copies[$decide[0]->keeper ?? 0]->folder, $decide[0]->rule]);
	}

	// spec: DUPLICATES-002.16
	public function testAPairRuleComesBeforeAMigratedRuleInListOrder(): void {
		$rules = new FolderRules(pairs: [FolderRules::key('Backup', 'Photos/Originals/2024') => 'Backup'], migrated: ['Photos/Originals', 'Backup']);

		$pair = DuplicateGroups::of([self::copy(10, 'Photos/Originals/2024', sha: self::SHA), self::copy(20, 'Backup', sha: self::SHA)], $rules);
		$this->assertSame(['Backup', KeeperRule::Folder], [$pair[0]->copies[$pair[0]->keeper ?? 0]->folder, $pair[0]->rule]);

		$migrated = DuplicateGroups::of([self::copy(10, 'Other', sha: self::SHA), self::copy(20, 'Photos/Originals/2024', sha: self::SHA)], $rules);
		$this->assertSame(['Photos/Originals/2024', KeeperRule::Folder], [$migrated[0]->copies[$migrated[0]->keeper ?? 0]->folder, $migrated[0]->rule]);

		$below = DuplicateGroups::of([self::copy(10, 'Photos/Originals/a', sha: self::SHA), self::copy(20, 'Photos/Originals/b', sha: self::SHA)], $rules);
		$this->assertSame([0, KeeperRule::Oldest], [$below[0]->keeper, $below[0]->rule]);
	}

	// spec: DUPLICATES-002.17
	public function testARuleNeverKeepsTheSmallerCopy(): void {
		$rules = new FolderRules(pairs: [FolderRules::key('A', 'B') => 'A']);

		$raw = DuplicateGroups::of([self::copy(10, 'A', sha: self::SHA), self::copy(20, 'B', sha: self::SHA, raw: true)], $rules);
		$this->assertSame([1, KeeperRule::Pair, DuplicateStatus::Check, 'other-larger'], [$raw[0]->keeper, $raw[0]->rule, $raw[0]->status, $raw[0]->reason]);
		$this->assertSame(100, $raw[0]->savedBytes);

		$pixels = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(width: 3000, height: 2000)), self::copy(20, 'B', visual: self::HASH)], $rules);
		$this->assertSame([1, KeeperRule::Original, DuplicateStatus::Check, 'other-larger'], [$pixels[0]->keeper, $pixels[0]->rule, $pixels[0]->status, $pixels[0]->reason]);

		$flags = DuplicateGroups::of([self::copy(10, 'A', sha: self::SHA, facts: self::facts(flag: Flag::Picked)), self::copy(20, 'B', sha: self::SHA, raw: true, facts: self::facts(flag: Flag::Rejected))], $rules);
		$this->assertSame([null, DuplicateStatus::Decide, 'flags-disagree'], [$flags[0]->keeper, $flags[0]->status, $flags[0]->reason]);

		$burst = DuplicateGroups::of([
			self::copy(10, 'A', visual: self::HASH, name: 'DSCF0495'),
			self::copy(20, 'B', sha: self::SHA, visual: self::HASH),
			self::copy(30, 'B', visual: self::HASH, name: 'DSCF0496'),
		], $rules);
		$this->assertSame([null, DuplicateStatus::Decide, 'burst-frames'], [$burst[0]->keeper, $burst[0]->status, $burst[0]->reason]);
	}

	// spec: DUPLICATES-002.19
	public function testASidecarNeverMakesASmallExportTheKeeper(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'Photos/Send', visual: self::HASH, facts: self::facts(width: 1200, height: 800), sidecar: true),
			self::copy(20, 'Photos/2024', visual: self::HASH, size: 8000),
		]);

		$this->assertSame([1, KeeperRule::Original, DuplicateStatus::Clear, 107], [$groups[0]->keeper, $groups[0]->rule, $groups[0]->status, $groups[0]->savedBytes]);
	}

	// spec: DUPLICATES-002.19
	public function testAKeeperWithFewerPixelsNeedsACheckWhicheverRuleChoseIt(): void {
		$pair = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(width: 1200, height: 800), raw: true), self::copy(20, 'B', visual: self::HASH)]);
		$this->assertSame([0, KeeperRule::Pair, DuplicateStatus::Check, 'other-larger'], [$pair[0]->keeper, $pair[0]->rule, $pair[0]->status, $pair[0]->reason]);

		$original = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH, facts: self::facts(software: 'GIMP 3.0')), self::copy(20, 'B', visual: self::HASH, facts: self::facts(width: 1200, height: 800)), self::copy(30, 'C', visual: self::HASH, facts: self::facts(width: 1200, height: 800, rating: 2))]);
		$this->assertSame([0, KeeperRule::Pixels, DuplicateStatus::Clear, null], [$original[0]->keeper, $original[0]->rule, $original[0]->status, $original[0]->reason]);
	}

	// spec: DUPLICATES-002.20
	public function testEqualJpegsWithOtherRawsAreNeitherExactNorClear(): void {
		$sha = static fn (string $digit): string => str_repeat($digit, 64);
		$with = static fn (?string $first, ?string $second, ?CopyFacts $facts = null): DuplicateGroup => DuplicateGroups::of([
			self::copy(10, 'Library', sha: self::SHA, raw: true, rawSha: $first),
			self::copy(20, 'Backup', sha: self::SHA, raw: true, rawSha: $second, facts: $facts),
		])[0];
		$read = static fn (DuplicateGroup $group): array => [$group->tier, $group->status, $group->reason, $group->keeper];

		$this->assertSame([DuplicateTier::Exact, DuplicateStatus::Clear, null, 0], $read($with($sha('2'), $sha('2'))));
		$this->assertSame([DuplicateTier::Same, DuplicateStatus::Decide, 'raw-differs', null], $read($with($sha('2'), $sha('3'))));
		$this->assertSame([DuplicateTier::Same, DuplicateStatus::Decide, 'raw-differs', null], $read($with($sha('2'), null)));
		$this->assertSame([DuplicateTier::Same, DuplicateStatus::Decide, 'raw-differs', null], $read($with(null, null)));
		$this->assertSame([DuplicateTier::Same, DuplicateStatus::Check, 'raw-differs', 1], $read($with($sha('2'), $sha('3'), self::facts(rating: 4))));
	}

	// spec: DUPLICATES-002.20
	public function testASameImageGroupChecksTheRawsBesideItsLeadsToo(): void {
		$groups = static fn (string $second): DuplicateGroup => DuplicateGroups::of([
			self::copy(10, 'A', visual: self::HASH, raw: true, rawSha: self::SHA),
			self::copy(20, 'B', visual: self::HASH, raw: true, rawSha: $second, facts: self::facts(software: 'GIMP 3.0')),
		])[0];

		$this->assertSame([DuplicateStatus::Clear, null, 0], [$groups(self::SHA)->status, $groups(self::SHA)->reason, $groups(self::SHA)->keeper]);
		$other = $groups(str_repeat('2', 64));
		$this->assertSame([DuplicateStatus::Check, 'raw-differs', 0], [$other->status, $other->reason, $other->keeper]);
	}

	// spec: DUPLICATES-002.20
	public function testALockedCopyWithAnotherRawStaysAndLeavesTheGroupClear(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'Trip', sha: self::SHA, raw: true, rawSha: self::SHA, facts: self::facts(rating: 3)),
			self::copy(20, 'Auswahl 2011', sha: self::SHA, raw: true, rawSha: str_repeat('2', 64)),
			self::copy(30, 'Backup', sha: self::SHA),
		], new FolderRules(locked: ['Auswahl 2011' => true]));

		$this->assertSame([DuplicateTier::Exact, DuplicateStatus::Clear, 0], [$groups[0]->tier, $groups[0]->status, $groups[0]->keeper]);
	}

	// spec: DUPLICATES-002.18
	public function testARuleNeverBeatsALockedCopy(): void {
		$rules = new FolderRules(migrated: ['Trips'], locked: ['Auswahl 2011' => true]);

		$groups = DuplicateGroups::of([self::copy(10, 'Trips', sha: self::SHA), self::copy(20, 'Auswahl 2011', sha: self::SHA, raw: true)], $rules);

		$this->assertSame([1, KeeperRule::Pair, DuplicateStatus::Clear], [$groups[0]->keeper, $groups[0]->rule, $groups[0]->status]);
	}

	// spec: DUPLICATES-006.13
	public function testALockedCopyIsMarkedAndLeftOutOfTheSpaceFreed(): void {
		$rules = new FolderRules(locked: ['Diashow Rom 2015' => true]);

		$groups = DuplicateGroups::of([self::copy(10, '2015/2015-05 Rom', sha: self::SHA, raw: true), self::copy(20, 'Diashow Rom 2015', sha: self::SHA), self::copy(30, 'Backup', sha: self::SHA)], $rules);

		$copies = $groups[0]->jsonSerialize()['copies'];
		$this->assertSame([0, 100], [$groups[0]->keeper, $groups[0]->savedBytes]);
		$this->assertSame([false, true, false], array_column($copies, 'locked'));
	}

	public function testAPairRuleDecidesOnlyBetweenItsTwoFolders(): void {
		$rules = new FolderRules(pairs: [FolderRules::key('A', 'B') => 'A']);

		$groups = DuplicateGroups::of([self::copy(10, 'A', sha: self::SHA), self::copy(20, 'B', sha: self::SHA), self::copy(30, 'C', sha: self::SHA, raw: true)], $rules);

		$this->assertSame([2, KeeperRule::Pair], [$groups[0]->keeper, $groups[0]->rule]);
	}

	public function testUnknownPixelsMakeNoExportButLoseOnPixels(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', sha: self::SHA, facts: self::facts(width: null, height: null)),
			self::copy(20, 'B', sha: self::SHA),
		]);

		$this->assertSame([1, KeeperRule::Pixels], [$groups[0]->keeper, $groups[0]->rule]);
	}

	public function testARuleThatLeavesSeveralHandsThemOn(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', sha: self::SHA),
			self::copy(20, 'B', sha: self::SHA, raw: true),
			self::copy(30, 'C', sha: self::SHA, raw: true, facts: self::facts(flag: Flag::Picked, keepRaw: true, label: ColourLabel::Red)),
		]);

		$this->assertSame([2, KeeperRule::Metadata], [$groups[0]->keeper, $groups[0]->rule]);
	}

	// spec: DUPLICATES-002.6
	public function testOnlyTheOldestSeparates(): void {
		$exact = DuplicateGroups::of([self::copy(20, 'B', sha: self::SHA), self::copy(10, 'A', sha: self::SHA)]);
		$this->assertSame([10, 20], self::leads($exact[0]));
		$this->assertSame([0, KeeperRule::Oldest, DuplicateStatus::Clear, null], [$exact[0]->keeper, $exact[0]->rule, $exact[0]->status, $exact[0]->reason]);

		$same = DuplicateGroups::of([self::copy(10, 'A', visual: self::HASH), self::copy(20, 'B', visual: self::flip(1))]);
		$this->assertSame([null, null, DuplicateStatus::Decide, 'no-rule', null], [$same[0]->keeper, $same[0]->rule, $same[0]->status, $same[0]->reason, $same[0]->savedBytes]);
	}

	// spec: DUPLICATES-002.7
	public function testAPickAndARejectNeedADecision(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', sha: self::SHA, raw: true, facts: self::facts(flag: Flag::Picked)),
			self::copy(20, 'B', sha: self::SHA, facts: self::facts(flag: Flag::Rejected)),
		]);

		$this->assertSame([null, null, DuplicateStatus::Decide, 'flags-disagree', null], [$groups[0]->keeper, $groups[0]->rule, $groups[0]->status, $groups[0]->reason, $groups[0]->savedBytes]);
	}

	public function testAPickAndAnUnflaggedCopyAreClear(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', sha: self::SHA, facts: self::facts(flag: Flag::Picked)),
			self::copy(20, 'B', sha: self::SHA, facts: self::facts(flag: Flag::Unflagged)),
		]);

		$this->assertSame([DuplicateStatus::Clear, 0, KeeperRule::Metadata], [$groups[0]->status, $groups[0]->keeper, $groups[0]->rule]);
	}

	// spec: DUPLICATES-002.8
	public function testSavedBytesAndTheOrder(): void {
		$other = str_repeat('3', 64);
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', sha: self::SHA, size: 100),
			self::copy(11, 'B', sha: self::SHA, size: 100, raw: true),
			self::copy(20, 'A', sha: $other, size: 500),
			self::copy(21, 'B', sha: $other, size: 500, sidecar: true),
			self::copy(30, 'A', visual: self::HASH, size: 900),
			self::copy(31, 'B', visual: self::flip(1), size: 900),
		]);

		$this->assertSame([[20, 21], [10, 11], [30, 31]], array_map(self::leads(...), $groups));
		$this->assertSame([507, 100, null], array_map(static fn (DuplicateGroup $group): ?int => $group->savedBytes, $groups));
	}

	public function testTheAnswerNamesEveryFieldOfACopy(): void {
		$groups = DuplicateGroups::of([
			self::copy(10, 'A', sha: self::SHA, raw: true, facts: self::facts(flag: Flag::Picked, rating: 3, label: ColourLabel::Blue, tags: ['Alps'])),
			self::copy(20, 'B', sha: self::SHA),
		]);

		$this->assertSame([
			'id' => hash('sha256', '10:e10,11:e11,20:e20'),
			'tier' => 'exact',
			'status' => 'clear',
			'reason' => null,
			'keeper' => 0,
			'rule' => 'pair',
			'savedBytes' => 100,
			'copies' => [
				[
					'lead' => 10,
					'folder' => 'A',
					'files' => [
						['fileId' => 10, 'name' => 'photo.jpg', 'size' => 100, 'etag' => 'e10', 'role' => 'rendered'],
						['fileId' => 11, 'name' => 'photo.cr3', 'size' => 100, 'etag' => 'e11', 'role' => 'raw'],
					],
					'width' => 6000,
					'height' => 4000,
					'captureTime' => self::TIME,
					'camera' => 'Canon EOS R5',
					'export' => false,
					'flag' => 'picked',
					'keepRaw' => false,
					'rating' => 3,
					'colourLabel' => 'blue',
					'tags' => ['Alps'],
					'locked' => false,
					'kept' => null,
				],
				[
					'lead' => 20,
					'folder' => 'B',
					'files' => [['fileId' => 20, 'name' => 'photo.jpg', 'size' => 100, 'etag' => 'e20', 'role' => 'rendered']],
					'width' => 6000,
					'height' => 4000,
					'captureTime' => self::TIME,
					'camera' => 'Canon EOS R5',
					'export' => false,
					'flag' => null,
					'keepRaw' => false,
					'rating' => null,
					'colourLabel' => null,
					'tags' => [],
					'locked' => false,
					'kept' => null,
				],
			],
		], $groups[0]->jsonSerialize());
	}

	public function testNoCopyOrASingleCopyFormsNoGroup(): void {
		$this->assertSame([], DuplicateGroups::of([]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A', sha: self::SHA, visual: self::HASH)]));
		$this->assertSame([], DuplicateGroups::of([self::copy(10, 'A'), self::copy(20, 'B')]));
	}

	/** A copy of a rendered file `<name>.jpg`, with its RAW and its sidecar as the next file ids. */
	private static function copy(int $lead, string $folder, ?string $sha = null, ?string $visual = null, ?CopyFacts $facts = null, int $size = 100, bool $raw = false, bool $sidecar = false, string $name = 'photo', ?string $rawSha = null): DuplicateCopy {
		$files = [['fileId' => $lead, 'name' => "$name.jpg", 'size' => $size, 'etag' => "e$lead", 'role' => 'rendered']];
		if ($raw) {
			$files[] = ['fileId' => $lead + 1, 'name' => "$name.cr3", 'size' => $size, 'etag' => 'e' . ($lead + 1), 'role' => 'raw'];
		}
		if ($sidecar) {
			$files[] = ['fileId' => $lead + 2, 'name' => "$name.xmp", 'size' => 7, 'etag' => 'e' . ($lead + 2), 'role' => 'sidecar'];
		}
		return new DuplicateCopy($lead, $folder, $files, $sha, $visual, $facts ?? self::facts(), $rawSha === null ? [] : [$lead + 1 => $rawSha]);
	}

	/** @param list<string> $tags */
	private static function facts(?int $time = self::TIME, ?string $camera = 'Canon EOS R5', ?int $width = 6000, ?int $height = 4000, ?string $software = null, ?Flag $flag = null, bool $keepRaw = false, ?int $rating = null, ?ColourLabel $label = null, array $tags = [], ?string $subSec = null): CopyFacts {
		return new CopyFacts($time, $camera, $width, $height, $software, $flag, $keepRaw, $rating, $label, $tags, $subSec);
	}

	/** The base hash with its lowest `$bits` bits flipped. */
	private static function flip(int $bits): string {
		return sprintf('%016x', hexdec(substr(self::HASH, 8)) ^ ((1 << $bits) - 1) | (hexdec(substr(self::HASH, 0, 8)) << 32));
	}

	/** @return list<int> */
	private static function leads(DuplicateGroup $group): array {
		return array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $group->copies);
	}
}
