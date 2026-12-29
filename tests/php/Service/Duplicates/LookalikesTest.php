<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Duplicates;

use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Domain\LookalikeScope;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Listing\CaptureTimes;
use OCA\Honeycomb\Service\Support\TurnTakenException;
use PHPUnit\Framework\TestCase;

final class LookalikesTest extends TestCase {
	use LookalikesFixture;

	private const int TRIP = 511;
	private const int PICKS = 512;
	private const int HIKE = 513;
	private const int DEEP = 514;
	private const int SHARED = 515;
	private const int LOCKED = 516;
	private const int SLIDESHOW = 517;
	private const int YEAR = 510;
	private const int OTHER_YEAR = 520;
	private const int BACKUP = 530;
	private const int SECOND = 1_700_000_000;

	#[\Override]
	protected function setUp(): void {
		$this->setUpLookalikes();
	}

	/**
	 * @param ?\Closure(): void $proceed
	 * @return array<string, mixed>
	 */
	private function lookUp(int $fileId = 1, string $scope = 'own,siblings,parent', ?\Closure $proceed = null): array {
		$photo = $this->photoNode($fileId);
		$this->assertNotNull($photo);
		return $this->lookalikes()->of($this->user(), $photo, LookalikeScope::fromRequest($scope), $proceed ?? static function (): void {
		});
	}

	/**
	 * @param array<string, mixed> $answer
	 * @return list<int>
	 */
	private static function similarIds(array $answer): array {
		/** @var list<array{fileId: int}> $similar */
		$similar = $answer['similar'];
		return array_column($similar, 'fileId');
	}

	/** @param array<string, mixed> $values */
	private function shotAt(int $fileId, int $time, array $values = []): void {
		$this->metadata[$fileId] = $this->metadata([CaptureTimes::KEY => $time, 'photos-ifd0' => ['Make' => 'Canon', 'Model' => 'EOS R5']] + $values);
	}

	// spec: DUPLICATES-006.27
	public function testACopyThatStaysNamesItsReasonAndFreesNothing(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', sha: self::SHA);
		$this->photo(2, self::BACKUP, 'IMG_1.jpg', sha: self::SHA);
		$this->kept->reasons = [2 => KeptReason::NoTrashBin];

		/** @var array{savedBytes: int, copies: list<array{kept: ?string}>} $copies */
		$copies = $this->lookUp()['copies'];

		$this->assertSame([null, 'noTrashBin'], array_column($copies['copies'], 'kept'));
		$this->assertSame(0, $copies['savedBytes']);
	}

	// spec: DUPLICATES-009.1
	public function testExactCopiesComeFromAnywhereWithTheirFolderKindAndAreNotSimilar(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', sha: self::SHA, visual: self::ZERO);
		$this->photo(2, self::BACKUP, 'IMG_1.jpg', sha: self::SHA, visual: self::ZERO);
		$this->photo(3, self::HIKE, 'IMG_1.jpg', sha: self::SHA, visual: self::ZERO);

		$answer = $this->lookUp();

		/** @var array{tier: string, copies: list<array{lead: int, folder: string, kind: string, folderId: ?int}>} $copies */
		$copies = $answer['copies'];
		$this->assertSame('exact', $copies['tier']);
		$this->assertSame([1, 2, 3], array_column($copies['copies'], 'lead'));
		$this->assertSame(['Photos/2024/Trip', 'Photos/Backup', 'Photos/2024/Hike'], array_column($copies['copies'], 'folder'));
		$this->assertSame(['other', 'backup', 'other'], array_column($copies['copies'], 'kind'));
		$this->assertSame([self::TRIP, self::BACKUP, self::HIKE], array_column($copies['copies'], 'folderId'));
		$this->assertSame([], $answer['similar']);
		$this->assertSame(0, $answer['notChecked']);
	}

	// spec: DUPLICATES-009.1
	public function testAPhotoWithoutACopyAnswersNoCopies(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', sha: self::SHA, visual: self::ZERO);
		$this->photo(2, self::BACKUP, 'IMG_2.jpg', sha: str_repeat('2', 64), visual: 'ffffffffffffffff');

		$this->assertNull($this->lookUp()['copies']);
	}

	// spec: DUPLICATES-009.2
	public function testTheSameImageIsACopyUntilItsGroupIsDismissed(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::BACKUP, 'IMG_1.jpg', visual: self::bitsOff(3));
		$this->shotAt(1, self::SECOND);
		$this->shotAt(2, self::SECOND);

		/** @var array{id: string, tier: string, copies: list<array{lead: int}>} $copies */
		$copies = $this->lookUp()['copies'];
		$this->assertSame('same', $copies['tier']);
		$this->assertSame([1, 2], array_column($copies['copies'], 'lead'));

		$this->dismissals->dismiss('alice', $copies['id'], 1);

		$this->assertNull($this->lookUp()['copies']);
	}

	// spec: DUPLICATES-009.2
	public function testARawInTheLoupeLooksUpThePictureOfItsPair(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', sha: self::SHA, visual: self::ZERO);
		$this->photo(4, self::TRIP, 'IMG_1.cr3', 300);
		$this->photo(2, self::BACKUP, 'IMG_1.jpg', sha: self::SHA);

		$answer = $this->lookUp(4);

		$this->assertSame([4, 1], [$answer['fileId'], $answer['lead']]);
		/** @var array{copies: list<array{lead: int}>} $copies */
		$copies = $answer['copies'];
		$this->assertSame([1, 2], array_column($copies['copies'], 'lead'));
	}

	// spec: DUPLICATES-009.3
	public function testHashesAtMostEightSameSizeLeadsOnTheSpotAndStoresNothing(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', 500);
		foreach (range(2, 11) as $fileId) {
			$this->photo($fileId, self::BACKUP, "IMG_$fileId.jpg", 500);
			$this->spotShas[$fileId] = hash('sha256', (string)$fileId);
		}
		$this->photo(20, self::BACKUP, 'IMG_20.jpg', 900);
		$this->spotShas[1] = self::SHA;
		$this->spotShas[5] = self::SHA;

		$answer = $this->lookUp();

		$this->assertSame([1, 2, 3, 4, 5, 6, 7, 8], $this->spotCalls);
		/** @var array{tier: string, copies: list<array{lead: int}>} $copies */
		$copies = $answer['copies'];
		$this->assertSame('exact', $copies['tier']);
		$this->assertSame([1, 5], array_column($copies['copies'], 'lead'));
		$this->assertSame(3, $answer['notChecked']);
		$this->assertSame([], $this->contentHashes->rows);
		$this->assertSame(0, $this->visualHashes->replaceCalls);
	}

	// spec: DUPLICATES-009.3
	public function testAStoredHashIsNotReadAgainAndAFailedReadCountsAsNotChecked(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', 500, sha: self::SHA);
		$this->photo(2, self::BACKUP, 'IMG_2.jpg', 500, sha: self::SHA);
		$this->photo(3, self::BACKUP, 'IMG_3.jpg', 500);

		$answer = $this->lookUp();

		$this->assertSame([3], $this->spotCalls);
		$this->assertSame(1, $answer['notChecked']);
		/** @var array{copies: list<array{lead: int}>} $copies */
		$copies = $answer['copies'];
		$this->assertSame([1, 2], array_column($copies['copies'], 'lead'));
	}

	// spec: DUPLICATES-009.3
	public function testALoneSizeIsNotHashed(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', 500);
		$this->photo(2, self::BACKUP, 'IMG_2.jpg', 600);

		$answer = $this->lookUp();

		$this->assertSame([], $this->spotCalls);
		$this->assertSame([null, 0], [$answer['copies'], $answer['notChecked']]);
	}

	// spec: DUPLICATES-009.4
	public function testSimilarMeansAtMostTenBitsAndLeavesTheShownPhotoOut(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::TRIP, 'IMG_2.jpg', visual: self::bitsOff(10));
		$this->photo(3, self::TRIP, 'IMG_3.jpg', visual: self::bitsOff(11));
		$this->photo(4, self::TRIP, 'IMG_4.jpg', visual: self::bitsOff(4));

		$answer = $this->lookUp();

		$this->assertSame([4, 2], self::similarIds($answer));
		/** @var list<array{bits: int, name: string, folder: string}> $similar */
		$similar = $answer['similar'];
		$this->assertSame([4, 10], array_column($similar, 'bits'));
		$this->assertSame(['IMG_4.jpg', 'Photos/2024/Trip'], [$similar[0]['name'], $similar[0]['folder']]);
	}

	// spec: DUPLICATES-009.4
	public function testWithoutAHashOfTheShownPhotoNothingIsSimilar(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg');
		$this->photo(2, self::TRIP, 'IMG_2.jpg', visual: self::ZERO);

		$this->assertSame([], $this->lookUp()['similar']);
	}

	// spec: DUPLICATES-009.5
	public function testTheScopeIsTheOwnFolderItsSiblingsAndItsParentWithoutSubfolders(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$close = self::bitsOff(3);
		$this->photo(2, self::TRIP, 'IMG_2.jpg', visual: $close);
		$this->photo(3, self::PICKS, 'IMG_3.jpg', visual: $close);
		$this->photo(4, self::HIKE, 'IMG_4.jpg', visual: $close);
		$this->photo(5, self::DEEP, 'IMG_5.jpg', visual: $close);
		$this->photo(6, self::YEAR, 'IMG_6.jpg', visual: $close);
		$this->photo(7, self::OTHER_YEAR, 'IMG_7.jpg', visual: $close);

		$all = $this->lookUp();

		$this->assertSame([2, 4, 6], self::similarIds($all));
		/** @var list<array{fileId: int, part: string, etag: string}> $found */
		$found = $all['similar'];
		$this->assertSame([2 => 'own', 4 => 'siblings', 6 => 'parent'], array_column($found, 'part', 'fileId'));
		$this->assertSame([2 => 'e2', 4 => 'e4', 6 => 'e6'], array_column($found, 'etag', 'fileId'));
		$this->assertSame([
			'own' => ['folders' => 1, 'photos' => 2],
			'siblings' => ['folders' => 4, 'photos' => 1],
			'parent' => ['folders' => 1, 'photos' => 1],
		], $all['scope']);
		$siblings = $this->lookUp(1, 'siblings');
		$this->assertSame([4], self::similarIds($siblings));
		$this->assertSame(['siblings' => ['folders' => 4, 'photos' => 1]], $siblings['scope']);
		$this->assertSame([2], self::similarIds($this->lookUp(1, 'own')));
		$this->assertSame([6], self::similarIds($this->lookUp(1, 'parent')));
	}

	// spec: DUPLICATES-009.6
	public function testASharedSiblingIsLeftOut(): void {
		$this->shared = ['/Photos/2024/Shared'];
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::SHARED, 'IMG_2.jpg', visual: self::bitsOff(3));
		$this->photo(3, self::HIKE, 'IMG_3.jpg', visual: self::bitsOff(3));

		$answer = $this->lookUp();

		$this->assertSame([3], self::similarIds($answer));
		/** @var array{siblings: array{folders: int}} $scope */
		$scope = $answer['scope'];
		$this->assertSame(3, $scope['siblings']['folders']);
		$this->assertSame(0, $answer['unreadable']);
	}

	// spec: DUPLICATES-009.7
	public function testAnUnreadableSiblingIsCounted(): void {
		$this->unreadable = ['/Photos/2024/Locked'];
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::LOCKED, 'IMG_2.jpg', visual: self::bitsOff(3));

		$answer = $this->lookUp();

		$this->assertSame([], $answer['similar']);
		$this->assertSame(1, $answer['unreadable']);
		$this->assertSame(0, $answer['notCompared']);
	}

	// spec: DUPLICATES-009.8
	public function testCountsTheScopePhotosWithoutACurrentHash(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::TRIP, 'IMG_2.jpg');
		$this->photo(3, self::HIKE, 'IMG_3.jpg', visual: self::ZERO);
		$this->visualHashes->rows[3] = new VisualHash(3, 'old', 1, self::ZERO);
		$this->photo(4, self::DEEP, 'IMG_4.jpg');

		$this->assertSame(2, $this->lookUp()['notCompared']);

		unset($this->visualHashes->rows[1]);

		$this->assertSame(3, $this->lookUp()['notCompared']);
	}

	// spec: DUPLICATES-009.14
	public function testNamesTheScopeFoldersThatHoldPhotosWithoutAHashSorted(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::TRIP, 'IMG_2.jpg');
		$this->photo(3, self::HIKE, 'IMG_3.jpg');
		$this->photo(4, self::YEAR, 'IMG_4.jpg');
		$this->photo(5, self::PICKS, 'IMG_5.jpg');
		$this->photo(6, self::OTHER_YEAR, 'IMG_6.jpg', visual: self::ZERO);

		$this->assertSame(['/Photos/2024', '/Photos/2024/Hike', '/Photos/2024/Trip'], $this->lookUp()['unhashedFolders']);
		$this->assertSame(['/Photos/2024/Hike'], $this->lookUp(1, 'siblings')['unhashedFolders']);
	}

	// spec: DUPLICATES-009.14
	public function testNamesNoFolderWhenEveryScopePhotoHasAHash(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::HIKE, 'IMG_2.jpg', visual: self::ZERO);

		$this->assertSame([], $this->lookUp()['unhashedFolders']);
	}

	/** @return array<string, array{string, list<string>}> */
	public static function libraryRoots(): array {
		return [
			'a root equal to one folder' => ['["/Photos/2024/Trip"]', ['/Photos/2024/Trip']],
			'a root above a folder only' => ['["/Photos/2024/Hike", "/Elsewhere"]', ['/Photos/2024/Hike']],
			'a root above all of them' => ['["/Photos"]', ['/Photos/2024', '/Photos/2024/Hike', '/Photos/2024/Trip']],
			'a root with no scope folder in it' => ['["/Elsewhere"]', []],
			'a sibling name sharing a root prefix' => ['["/Photos/2024/Tri"]', []],
			'no roots set' => ['[]', ['/Photos/2024', '/Photos/2024/Hike', '/Photos/2024/Trip']],
		];
	}

	/** @param list<string> $expected */
	// spec: DUPLICATES-009.14
	#[\PHPUnit\Framework\Attributes\DataProvider('libraryRoots')]
	public function testNamesOnlyFoldersInsideALibraryRootAndAllWhenNoneIsSet(string $roots, array $expected): void {
		$this->roots = $roots;
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::TRIP, 'IMG_2.jpg');
		$this->photo(3, self::HIKE, 'IMG_3.jpg');
		$this->photo(4, self::YEAR, 'IMG_4.jpg');

		$this->assertSame($expected, $this->lookUp()['unhashedFolders']);
		$this->assertSame(3, $this->lookUp()['notCompared']);
	}

	// spec: DUPLICATES-009.9
	public function testEachSimilarPhotoCarriesKindLockDoneOffsetAndSeries(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::SLIDESHOW, 'IMG_2.jpg', visual: self::bitsOff(3));
		$this->photo(3, self::HIKE, 'IMG_3.jpg', visual: self::bitsOff(4));
		$this->photo(4, self::HIKE, 'IMG_4.jpg', visual: self::bitsOff(5));
		$this->shotAt(1, self::SECOND);
		$this->shotAt(3, self::SECOND + 4);
		$this->shotAt(4, self::SECOND + 40);
		$this->done->rows[self::HIKE] = new FolderDone(self::HIKE, 'alice', 1, 2);

		/** @var list<array{fileId: int, kind: string, locked: bool, done: bool, offset: ?int, series: bool}> $similar */
		$similar = $this->lookUp()['similar'];

		$this->assertSame(['fileId' => 2, 'offset' => null, 'series' => false, 'kind' => 'slideshow', 'locked' => true, 'done' => false], array_intersect_key($similar[0], array_flip(['fileId', 'kind', 'locked', 'done', 'offset', 'series'])));
		$this->assertSame(['fileId' => 3, 'offset' => 4, 'series' => true, 'kind' => 'other', 'locked' => false, 'done' => true], array_intersect_key($similar[1], array_flip(['fileId', 'kind', 'locked', 'done', 'offset', 'series'])));
		$this->assertSame([4, 40, false], [$similar[2]['fileId'], $similar[2]['offset'], $similar[2]['series']]);

		$this->released->ids['alice'] = [self::SLIDESHOW];

		/** @var list<array{locked: bool}> $released */
		$released = $this->lookUp()['similar'];
		$this->assertFalse($released[0]['locked']);
	}

	// spec: EDIT-007.2
	public function testEachSimilarPhotoNamesItsSidecars(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::HIKE, 'IMG_2.jpg', visual: self::bitsOff(3));
		$this->files->sidecars[] = ['fileId' => 7, 'parent' => self::HIKE, 'name' => 'IMG_2.jpg.xmp', 'size' => 10, 'etag' => 'e7'];

		/** @var list<array{members: list<int>, sidecarIds: list<int>}> $similar */
		$similar = $this->lookUp()['similar'];

		$this->assertSame([[[2], [7]]], array_map(static fn (array $photo): array => [$photo['members'], $photo['sidecarIds']], $similar));
	}

	// spec: DUPLICATES-009.9
	public function testEachSimilarPhotoNamesItsPhotoMembers(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::HIKE, 'IMG_2.jpg', visual: self::bitsOff(3));
		$this->photo(5, self::HIKE, 'IMG_2.cr3', 300);

		/** @var list<array{fileId: int, members: list<int>}> $similar */
		$similar = $this->lookUp()['similar'];

		$this->assertSame([[2, [2, 5]]], array_map(static fn (array $photo): array => [$photo['fileId'], $photo['members']], $similar));
	}

	// spec: DUPLICATES-009.9
	public function testAnotherCameraIsNoSeries(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::TRIP, 'IMG_2.jpg', visual: self::bitsOff(4));
		$this->shotAt(1, self::SECOND);
		$this->metadata[2] = $this->metadata([CaptureTimes::KEY => self::SECOND - 2, 'photos-ifd0' => ['Make' => 'Fujifilm', 'Model' => 'X-T5']]);

		/** @var list<array{offset: ?int, series: bool}> $similar */
		$similar = $this->lookUp()['similar'];

		$this->assertSame([-2, false], [$similar[0]['offset'], $similar[0]['series']]);
	}

	// spec: DUPLICATES-009.12
	public function testTheStoresAreReadInAFixedNumberOfQueriesAtTenAndAHundredThousandRows(): void {
		$counts = [];
		foreach ([10_000, 100_000] as $rows) {
			$this->setUpLookalikes();
			$this->metadataCalls = [];
			$this->photo(1, self::TRIP, 'IMG_1.jpg', sha: self::SHA, visual: self::ZERO);
			$this->photo(2, self::BACKUP, 'IMG_1.jpg', sha: self::SHA);
			foreach (range(10, $rows) as $fileId) {
				$this->photo($fileId, $fileId <= 10_000 ? self::HIKE : self::OTHER_YEAR, "IMG_$fileId.jpg", 200 + $fileId % 7, visual: substr(hash('sha256', (string)$fileId), 0, 16));
			}

			$answer = $this->lookUp();

			/** @var array{copies: list<array{lead: int}>} $copies */
			$copies = $answer['copies'];
			$this->assertSame([1, 2], array_column($copies['copies'], 'lead'));
			$counts[$rows] = [count($this->files->hashCalls), count($this->contentHashes->findCalls), count($this->visualHashes->findCalls), count($this->metadataCalls), $this->kinds->overrideCalls, count($this->spotCalls), $this->libraryHashes->calls];
		}

		$this->assertSame($counts[10_000], $counts[100_000]);
		$this->assertSame(0, $counts[100_000][5]);
	}

	// spec: DUPLICATES-009.2
	public function testReachesACopyOfACopyThroughHashAndContent(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::BACKUP, 'IMG_1.jpg', sha: self::SHA, visual: self::bitsOff(6));
		$this->photo(3, self::OTHER_YEAR, 'IMG_1.jpg', 300, sha: self::SHA);
		$this->photo(4, self::DEEP, 'IMG_1.jpg', visual: self::bitsOff(12));
		$this->photo(5, self::DEEP, 'IMG_5.jpg', visual: self::bitsOff(19));
		foreach (range(1, 5) as $fileId) {
			$this->shotAt($fileId, self::SECOND);
		}

		/** @var array{copies: list<array{lead: int}>} $copies */
		$copies = $this->lookUp()['copies'];

		$this->assertSame([1, 2, 3, 4], array_column($copies['copies'], 'lead'));
	}

	// spec: DUPLICATES-009.2
	public function testAnswersTheSameGroupAsTheListOfDuplicatesForEveryPhoto(): void {
		$folders = [self::TRIP, self::PICKS, self::HIKE, self::YEAR, self::BACKUP, self::SLIDESHOW];
		$pick = static fn (string $seed, int $below): int => (int)hexdec(substr(hash('sha256', $seed), 0, 8)) % $below;
		foreach (range(1, 90) as $fileId) {
			$family = $pick("family$fileId", 12);
			$near = sprintf('%04x%s%04x', $family * 2_741, str_repeat(sprintf('%02x', $family * 11), 4), (1 << $pick("bits$fileId", 9)) - 1);
			// Every ninth photo is the RAW of the one before; the names are letters, as two camera counters would tell burst frames.
			$isRaw = $fileId % 9 === 0;
			$picture = $isRaw ? $fileId - 1 : $fileId;
			$name = 'P_' . chr(97 + intdiv($picture, 26)) . chr(97 + $picture % 26);
			$sha = $fileId % 4 === 0 ? null : hash('sha256', (string)($family % 7));
			$this->photo($fileId, $folders[$pick("folder$picture", count($folders))], $name . ($isRaw ? '.cr3' : '.jpg'), 1_000 + $family, $sha, $fileId % 5 === 0 ? null : $near);
			if ($fileId % 11 === 0) {
				$this->visualHashes->rows[$fileId] = new VisualHash($fileId, 'old', 1, $near);
			}
			if ($fileId % 3 !== 0) {
				$this->shotAt($fileId, self::SECOND);
			}
		}
		$this->lookalikes();
		$expected = [];
		foreach ($this->library->groups($this->user(), '') as $group) {
			foreach ($group->copies as $copy) {
				foreach ($copy->photoIds() as $fileId) {
					$expected[$fileId] = $group->id;
				}
			}
		}
		$this->assertGreaterThan(30, count($expected));
		$this->assertLessThan(90, count($expected));

		$found = [];
		foreach (range(1, 90) as $fileId) {
			/** @var ?array{id: string} $copies */
			$copies = $this->lookUp($fileId)['copies'];
			if ($copies !== null) {
				$found[$fileId] = $copies['id'];
			}
		}

		ksort($expected);
		$this->assertSame($expected, $found);
	}

	// spec: DUPLICATES-009.12
	public function testReadsTheNamesOnlyOfTheFoldersThatHoldACandidateOrLieInTheScope(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::BACKUP, 'IMG_1.jpg', visual: self::bitsOff(3));
		$this->photo(3, self::OTHER_YEAR, 'IMG_3.jpg', 300, visual: 'ffffffffffffffff');

		$this->lookUp(1, 'own');

		$this->assertEqualsCanonicalizing([self::TRIP, self::BACKUP], array_values(array_unique(array_merge(...$this->files->hashCalls))));
	}

	// spec: DUPLICATES-009.18
	public function testStopsAtTheNextStepWhenItIsNoLongerWanted(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', 500, visual: self::ZERO);
		$this->photo(2, self::BACKUP, 'IMG_2.jpg', 500);
		$this->photo(3, self::BACKUP, 'IMG_3.jpg', 500);
		$this->spotShas = [1 => self::SHA, 2 => self::SHA, 3 => self::SHA];
		$steps = 0;
		$ended = false;

		try {
			$this->lookUp(proceed: static function () use (&$steps): void {
				if (++$steps === 3) {
					throw new TurnTakenException('no longer wanted');
				}
			});
		} catch (TurnTakenException) {
			$ended = true;
		}

		$this->assertTrue($ended);
		$this->assertSame([1, 2], $this->spotCalls);
	}

	/** @return array<string, array{int, array{int, int, int}}> the step that ends the look-up, and the reads of the hashes, the names and the scope's hashes before it */
	public static function stepsWithNothingToHash(): array {
		return [
			'before the copies are read' => [1, [1, 2, 0]],
			'before the hashes of the library are compared' => [2, [2, 2, 1]],
			'before the own folder is compared' => [3, [2, 4, 2]],
			'before the other folders of the scope are read' => [4, [2, 4, 3]],
		];
	}

	/** @param array{int, int, int} $reads */
	// spec: DUPLICATES-009.18
	#[\PHPUnit\Framework\Attributes\DataProvider('stepsWithNothingToHash')]
	public function testReadsNothingFurtherAfterAnyStepWithNothingToHash(int $last, array $reads): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg', visual: self::ZERO);
		$this->photo(2, self::HIKE, 'IMG_2.jpg', 200, visual: 'ffffffffffffffff');
		$steps = 0;
		$ended = false;

		try {
			$this->lookUp(proceed: static function () use (&$steps, $last): void {
				if (++$steps === $last) {
					throw new TurnTakenException('no longer wanted');
				}
			});
		} catch (TurnTakenException) {
			$ended = true;
		}

		$this->assertTrue($ended);
		$this->assertSame($reads, [$this->libraryHashes->calls, count($this->files->hashCalls), count($this->visualHashes->findCalls)]);
		$this->assertSame([], $this->spotCalls);
	}

	// spec: DUPLICATES-009.8
	public function testCountsTheShownPhotoOnceWhenItsFolderIsNotInTheScope(): void {
		$this->photo(1, self::TRIP, 'IMG_1.jpg');
		$this->photo(2, self::TRIP, 'IMG_2.jpg');
		$this->photo(3, self::HIKE, 'IMG_3.jpg');

		$siblings = $this->lookUp(1, 'siblings');

		$this->assertSame([2, ['/Photos/2024/Hike']], [$siblings['notCompared'], $siblings['unhashedFolders']]);
		$this->assertSame([3, ['/Photos/2024/Hike', '/Photos/2024/Trip']], [$this->lookUp()['notCompared'], $this->lookUp()['unhashedFolders']]);
	}
}
