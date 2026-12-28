<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureGroups;
use PHPUnit\Framework\TestCase;

final class PictureGroupsTest extends TestCase {
	/**
	 * @param list<string> $paths
	 * @param ?array{string, string} $subfolders
	 * @return list<array{members: list<string>, sidecars: list<string>}> the groups by path, by the walk position of its first member
	 */
	private function groupsOf(array $paths, ?array $subfolders = null): array {
		return array_map(
			static fn (array $group): array => ['members' => array_map(static fn (int $key): string => $paths[$key], $group['members']), 'sidecars' => array_map(static fn (int $key): string => $paths[$key], $group['sidecars'])],
			PictureGroups::of($paths, PairingExtensions::defaults(), $subfolders),
		);
	}

	// spec: LISTING-001.6
	public function testARawAndItsJpegAreOnePictureWithTheirSidecars(): void {
		$groups = $this->groupsOf(['/P/IMG_1.JPG', '/P/IMG_1.NEF', '/P/IMG_1.NEF.xmp', '/P/IMG_2.JPG']);

		$this->assertSame([
			['members' => ['/P/IMG_1.NEF', '/P/IMG_1.JPG'], 'sidecars' => ['/P/IMG_1.NEF.xmp']],
			['members' => ['/P/IMG_2.JPG'], 'sidecars' => []],
		], $groups);
	}

	// spec: LISTING-001.6
	public function testTwoRendersOfOneNameAreTwoPicturesAndNeverPair(): void {
		$groups = $this->groupsOf(['/P/A.JPG', '/P/a.jpeg', '/P/A.NEF']);

		$this->assertSame([['/P/A.JPG'], ['/P/a.jpeg'], ['/P/A.NEF']], array_column($groups, 'members'));
	}

	// spec: LISTING-001.6
	public function testTheSameNameInTwoFoldersIsTwoPictures(): void {
		$groups = $this->groupsOf(['/P/a/IMG_1.JPG', '/P/b/IMG_1.NEF']);

		$this->assertCount(2, $groups);
	}

	// spec: LISTING-001.6
	public function testASidecarFindsItsOwnerBySharedBaseNameAndByDarktableDuplicate(): void {
		$groups = $this->groupsOf(['/P/IMG_1.JPG', '/P/IMG_1.xmp', '/P/IMG_2.NEF', '/P/IMG_2_01.NEF.xmp', '/P/lost.xmp']);

		$this->assertSame([['/P/IMG_1.xmp'], ['/P/IMG_2_01.NEF.xmp']], array_column($groups, 'sidecars'));
	}

	// spec: SELFOLDERS-004.15
	public function testASidecarOfNamesThatDifferOnlyInCaseBelongsToTheExactOne(): void {
		$groups = $this->groupsOf(['/P/IMG_1.JPG', '/P/img_1.jpg', '/P/img_1.jpg.xmp', '/P/IMG_1_01.JPG.xmp', '/P/Img_1.jpg.xmp']);

		$this->assertSame([
			['members' => ['/P/IMG_1.JPG'], 'sidecars' => ['/P/IMG_1_01.JPG.xmp']],
			['members' => ['/P/img_1.jpg'], 'sidecars' => ['/P/img_1.jpg.xmp']],
		], $groups);
	}

	// spec: LISTING-001.6
	public function testSeparateSubfoldersPairAcrossTheirParent(): void {
		$groups = $this->groupsOf(['/P/RAW/IMG_1.NEF', '/P/JPG/IMG_1.JPG', '/P/RAW/IMG_1.NEF.xmp'], ['RAW', 'JPG']);

		$this->assertSame([['members' => ['/P/RAW/IMG_1.NEF', '/P/JPG/IMG_1.JPG'], 'sidecars' => ['/P/RAW/IMG_1.NEF.xmp']]], $groups);
	}

	// spec: LISTING-001.6
	public function testFilesOfNeitherRoleAreNoPicture(): void {
		$this->assertSame([], $this->groupsOf(['/P/song.mp3', '/P/.jpg', '/P/orphan.xmp']));
	}

	// spec: LISTING-002.12
	public function testAVideoIsAPictureOfItsOwnWithItsMemberNamedSidecar(): void {
		$groups = $this->groupsOf(['/P/IMG_1.MOV', '/P/IMG_1.HEIC', '/P/IMG_1.MOV.xmp']);

		$this->assertSame([
			['members' => ['/P/IMG_1.MOV'], 'sidecars' => ['/P/IMG_1.MOV.xmp']],
			['members' => ['/P/IMG_1.HEIC'], 'sidecars' => []],
		], $groups);
	}

	// spec: LISTING-001.25
	public function testAFolderLargerThanABatchIsGroupedWholeAndInWalkOrder(): void {
		$count = 6_000;
		$paths = [...array_map(static fn (int $n): string => "/P/IMG_$n.JPG", range(0, $count - 1)), '/Q/ONLY.JPG', ...array_map(static fn (int $n): string => "/P/IMG_$n.NEF", range(0, $count - 1))];

		$groups = $this->groupsOf($paths);

		$this->assertCount($count + 1, $groups);
		$this->assertSame(['/Q/ONLY.JPG'], $groups[0]['members']);
		$this->assertSame(['/P/IMG_0.NEF', '/P/IMG_0.JPG'], $groups[1]['members']);
		$this->assertSame(['/P/IMG_5999.NEF', '/P/IMG_5999.JPG'], $groups[$count]['members']);
	}

	// spec: LISTING-002.13
	public function testNamesCompareIgnoringCaseBeyondAscii(): void {
		$groups = $this->groupsOf(['/P/ÜBERSEE.NEF', '/P/übersee.jpg', '/P/übersee.xmp', '/P/ÉTÉ.NEF', '/P/été.nef.xmp', '/P/été_01.nef.xmp']);

		$this->assertSame([
			['members' => ['/P/ÜBERSEE.NEF', '/P/übersee.jpg'], 'sidecars' => ['/P/übersee.xmp']],
			['members' => ['/P/ÉTÉ.NEF'], 'sidecars' => ['/P/été.nef.xmp', '/P/été_01.nef.xmp']],
		], $groups);
	}
}
