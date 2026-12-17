<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\SelectionFolders\CopyMatcher;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\ExifReader;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\MatchResult;
use OCA\Honeycomb\SelectionFolders\MatchRule;
use OCA\Honeycomb\SelectionFolders\StoredVisualHashes;
use OCA\Honeycomb\SelectionFolders\VisualTieBreak;
use OCA\Honeycomb\Tests\Fixture;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use PHPUnit\Framework\TestCase;

/** The lookup of an original by DocumentID tiers, then content hash, then EXIF with its visual tie-break (SELFOLDERS-002, ADR 0105, 0117). */
final class CopyMatcherTest extends TestCase {
	private const string SECOND = '2009:05:01 10:00:00';
	private const string ZERO = '0000000000000000';

	private FakeVisualHashStore $visual;

	#[\Override]
	protected function setUp(): void {
		$this->visual = new FakeVisualHashStore();
	}

	private static function key(?string $subSec = null, string $model = 'Body One', string $time = self::SECOND): ExifKey {
		return new ExifKey($time, $subSec, 'Maker', $model);
	}

	/** A read row of a picture. */
	private static function row(int $fileId, int $pictureId, ?string $hash = null, ?ExifKey $exif = null, DocumentIds $ids = new DocumentIds(), string $role = FileRow::RENDERED, bool $unreadable = false): FileRow {
		return FileRow::listed($fileId, FileRow::LIBRARY, $pictureId, null, "/Photos/$fileId.jpg", 10, 'e' . $fileId, $role)
			->withRead($ids, $exif, $hash, $unreadable);
	}

	/** A visual hash `$bits` bits from the copy's, which is all zeros. */
	private static function apart(int $bits): string {
		return sprintf('%016x', $bits === 0 ? 0 : (1 << $bits) - 1);
	}

	/**
	 * Stores the method-1 visual hash of each file's current etag.
	 * @param array<int, string> $byFile
	 */
	private function hashes(array $byFile): void {
		foreach ($byFile as $fileId => $hash) {
			$this->visual->rows[$fileId] = new VisualHash($fileId, 'e' . $fileId, VisualTieBreak::METHOD, $hash);
		}
	}

	/** @param list<FileRow> $library */
	private function matcher(array $library): CopyMatcher {
		return new CopyMatcher($library, new StoredVisualHashes($this->visual));
	}

	// spec: SELFOLDERS-002.1
	public function testDocumentIdMatchesFirstThroughTheSidecarOfTheOriginal(): void {
		$matcher = $this->matcher([
			self::row(10, 10),
			self::row(11, 10, role: FileRow::SIDECAR, ids: new DocumentIds(['did:original'])),
			self::row(20, 20, exif: self::key()),
		]);

		$match = $matcher->match([self::row(1, 1, 'x', self::key(), new DocumentIds(['did:export'], ['did:original']))]);

		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [10]), $match);
	}

	// spec: SELFOLDERS-002.1
	public function testALibraryPicturesSourceIdIsNoKey(): void {
		$matcher = $this->matcher([self::row(10, 10, ids: new DocumentIds(['did:other'], ['did:original']))]);

		$this->assertEquals(new MatchResult(null, []), $matcher->match([self::row(1, 1, ids: new DocumentIds([], ['did:original']))]));
	}

	// spec: SELFOLDERS-002.1
	public function testTierOneFindsTheEditedFileThatKeepsItsSourcesOriginalId(): void {
		$matcher = $this->matcher([
			self::row(10, 10, ids: new DocumentIds(['did:source'], [], ['did:camera'])),
			self::row(20, 20, ids: new DocumentIds(['did:edited'], ['did:source'], ['did:camera'])),
		]);

		$match = $matcher->match([self::row(1, 1, 'x', ids: new DocumentIds(['did:export'], ['did:edited'], ['did:camera']))]);

		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [20]), $match);
	}

	// spec: SELFOLDERS-002.1
	public function testTheTiersAreAskedInOrder(): void {
		$matcher = $this->matcher([
			self::row(10, 10, ids: new DocumentIds(['did:a'], [], ['did:camera'])),
			self::row(20, 20, ids: new DocumentIds(['did:b'], [], ['did:camera'])),
			self::row(30, 30, ids: new DocumentIds(['did:c'], [], ['did:lone'])),
		]);

		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [20]), $matcher->match([self::row(1, 1, ids: new DocumentIds(['did:b'], [], ['did:a']))]), 'tier 2 before tier 3');
		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [10]), $matcher->match([self::row(1, 1, ids: new DocumentIds(['did:x'], [], ['did:a']))]), 'tier 3 before tier 4');
		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [30]), $matcher->match([self::row(1, 1, ids: new DocumentIds(['did:x'], ['did:y'], ['did:lone']))]), 'tier 4');
		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [10, 20]), $matcher->match([self::row(1, 1, ids: new DocumentIds(['did:x'], [], ['did:camera']))]), 'tier 4 with two pictures');
	}

	// spec: SELFOLDERS-002.1, SELFOLDERS-002.9
	public function testATierWithTwoPicturesStopsTheMatchBeforeALaterTier(): void {
		$matcher = $this->matcher([
			self::row(10, 10, ids: new DocumentIds(['did:a'])),
			self::row(20, 20, ids: new DocumentIds(['did:b'])),
			self::row(30, 30, ids: new DocumentIds(['did:c'])),
		]);

		$match = $matcher->match([self::row(1, 1, ids: new DocumentIds(['did:c'], ['did:a', 'did:b']))]);

		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [10, 20]), $match);
	}

	// spec: SELFOLDERS-002.2
	public function testTheContentHashMatchesSecond(): void {
		$matcher = $this->matcher([self::row(10, 10, 'aaa'), self::row(20, 20, 'bbb', self::key())]);

		$this->assertEquals(new MatchResult(MatchRule::ContentHash, [10]), $matcher->match([self::row(1, 1, 'aaa', self::key())]));
	}

	// spec: SELFOLDERS-002.3
	public function testExifMatchesThirdOnlyWithTheWholeKey(): void {
		$matcher = $this->matcher([self::row(10, 10, 'aaa', self::key('12'))]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [10]), $matcher->match([self::row(1, 1, 'bbb', self::key())]));
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10]), $matcher->match([self::row(1, 1, 'bbb', self::key('120'))]));
		$this->assertEquals(new MatchResult(null, []), $matcher->match([self::row(1, 1, 'bbb', null)]));
		$this->assertEquals(new MatchResult(null, []), $matcher->match([self::row(1, 1, 'bbb', self::key('13'))]));
		$this->assertEquals(new MatchResult(null, []), $matcher->match([self::row(1, 1, 'bbb', self::key('012'))]));
		$this->assertEquals(new MatchResult(null, []), $matcher->match([self::row(1, 1, 'bbb', self::key('12', 'Body Two'))]));
	}

	// spec: SELFOLDERS-002.27
	public function testABurstInOneSecondIsToldApartByTheVisualDistance(): void {
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key()), self::row(20, 20, 'b', self::key())]);
		$this->hashes([1 => self::ZERO, 10 => self::apart(1), 20 => self::apart(9)]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [10]), $matcher->match([self::row(1, 1, 'c', self::key())]));
	}

	// spec: SELFOLDERS-002.27
	public function testTheNearestMayBeSixBitsAwayWithTheNextThreeFarther(): void {
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key()), self::row(20, 20, 'b', self::key())]);
		$this->hashes([1 => self::ZERO, 10 => self::apart(9), 20 => self::apart(6)]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [20]), $matcher->match([self::row(1, 1, 'c', self::key())]));
	}

	// spec: SELFOLDERS-002.9, SELFOLDERS-002.27
	public function testABurstTooCloseIsAmbiguous(): void {
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key()), self::row(20, 20, 'b', self::key())]);

		$this->hashes([1 => self::ZERO, 10 => self::apart(1), 20 => self::apart(2)]);
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]), 'a gap of 1 bit');

		$this->hashes([10 => self::apart(4), 20 => self::apart(6)]);
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]), 'a gap of 2 bits');

		$this->hashes([10 => self::apart(7), 20 => self::apart(12)]);
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]), 'the nearest 7 bits away');
	}

	// spec: SELFOLDERS-002.9, SELFOLDERS-002.27
	public function testTheSamePictureStoredInTwoFoldersIsAmbiguous(): void {
		$ids = new DocumentIds(['did:a'], [], ['did:camera']);
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key(), $ids), self::row(20, 20, 'a2', self::key(), $ids)]);
		$this->hashes([1 => self::ZERO, 10 => self::apart(1), 20 => self::apart(1)]);

		$this->assertEquals(new MatchResult(MatchRule::DocumentId, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key(), new DocumentIds(['did:x'], ['did:a']))]));
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]));
	}

	// spec: SELFOLDERS-002.27
	public function testTwoBodiesOfTheSameModelInTheSameSecondAreAmbiguous(): void {
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key()), self::row(20, 20, 'b', self::key())]);
		$this->hashes([1 => self::ZERO, 10 => self::apart(3), 20 => self::apart(5)]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]));
	}

	// spec: SELFOLDERS-002.27
	public function testACandidateOrACopyWithoutAStoredVisualHashIsAmbiguous(): void {
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key()), self::row(20, 20, 'b', self::key())]);

		$this->hashes([1 => self::ZERO, 10 => self::apart(0)]);
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]), 'a candidate without');

		$this->visual->rows = [];
		$this->hashes([10 => self::apart(0), 20 => self::apart(20)]);
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]), 'the copy without');

		$this->hashes([1 => self::ZERO]);
		$this->visual->rows[20] = new VisualHash(20, 'an-older-etag', VisualTieBreak::METHOD, self::apart(20));
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]), 'a hash of another etag');

		$this->visual->rows[20] = new VisualHash(20, 'e20', VisualTieBreak::METHOD + 1, self::apart(20));
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'c', self::key())]), 'a hash of another method');
	}

	// spec: SELFOLDERS-002.27
	public function testARawOnlyPictureTiesBreakWithItsRawsHash(): void {
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key(), role: FileRow::RAW), self::row(20, 20, 'b', self::key()), self::row(21, 20, 'b-raw', self::key(), role: FileRow::RAW)]);
		$this->hashes([1 => self::ZERO, 10 => self::apart(0), 20 => self::apart(10), 21 => self::apart(0)]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [10]), $matcher->match([self::row(1, 1, 'c', self::key())]));
	}

	// spec: SELFOLDERS-002.28
	public function testTheVisualHashFindsNothingOnItsOwn(): void {
		$matcher = $this->matcher([self::row(10, 10, 'a', self::key())]);
		$this->hashes([1 => self::ZERO, 10 => self::ZERO]);

		$this->assertEquals(new MatchResult(null, []), $matcher->match([self::row(1, 1, 'c', null)]));
	}

	// spec: SELFOLDERS-002.28
	public function testAPanoramaIsNotTheFrameOfTheSameSecondWithOtherSubseconds(): void {
		$frame = self::row(10, 10, 'a', self::key('12'));
		$panorama = self::row(20, 20, 'b', self::key('45'));

		$this->assertEquals(new MatchResult(null, []), $this->matcher([$frame])->match([self::row(1, 1, 'c', self::key('45'))]));
		$this->assertEquals(new MatchResult(MatchRule::Exif, [20]), $this->matcher([$frame, $panorama])->match([self::row(1, 1, 'c', self::key('45'))]));
	}

	// spec: SELFOLDERS-002.28
	public function testAnHdrResultIsNotTakenForItsFirstBracketFrame(): void {
		$read = static fn (string $name): ?ExifKey => (new ExifReader())->read(Fixture::read(__DIR__ . '/../../fixtures/selection-folders/' . $name))->key;
		$matcher = new CopyMatcher([self::row(10, 10, 'frame', $read('hdr-frame.jpg')), self::row(20, 20, 'merged', $read('hdr-merged.jpg'))]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'export', $read('hdr-export.jpg'))]));
	}

	// spec: SELFOLDERS-002.28
	public function testAnHdrResultCloseToItsFrameStaysAmbiguous(): void {
		$matcher = $this->matcher([self::row(10, 10, 'frame', self::key('5')), self::row(20, 20, 'merged', self::key('5'))]);
		$this->hashes([1 => self::ZERO, 10 => self::apart(3), 20 => self::apart(1)]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'export', self::key('50'))]));
	}

	// spec: SELFOLDERS-002.9
	public function testARuleThatFindsTwoPicturesStopsTheMatch(): void {
		$matcher = $this->matcher([self::row(10, 10, 'aaa', self::key()), self::row(20, 20, 'zzz', self::key()), self::row(30, 30, 'bbb')]);

		$this->assertEquals(new MatchResult(MatchRule::ContentHash, [30]), $matcher->match([self::row(1, 1, 'bbb', self::key())]));
		$this->assertEquals(new MatchResult(MatchRule::Exif, [10, 20]), $matcher->match([self::row(1, 1, 'ccc', self::key())]));
	}

	// spec: SELFOLDERS-002.10
	public function testSeveralFilesOfOneHashAreAllFound(): void {
		$matcher = $this->matcher([self::row(10, 10, 'aaa'), self::row(20, 20, 'aaa')]);

		$this->assertEquals(new MatchResult(MatchRule::ContentHash, [10, 20]), $matcher->match([self::row(1, 1, 'aaa')]));
	}

	// spec: SELFOLDERS-002.12
	public function testTheMembersOfOnePictureAreOneOriginal(): void {
		$matcher = $this->matcher([self::row(10, 10, 'aaa', self::key()), self::row(11, 10, 'raw', self::key(), role: FileRow::RAW)]);

		$this->assertEquals(new MatchResult(MatchRule::Exif, [10]), $matcher->match([self::row(1, 1, 'zzz', self::key())]));
	}

	// spec: SELFOLDERS-002.18
	public function testAnUnreadableOrUnreadLibraryFileIsNoOriginal(): void {
		$unread = FileRow::listed(20, FileRow::LIBRARY, 20, null, '/P/b.jpg', 10, 'e', FileRow::RENDERED);
		$matcher = $this->matcher([self::row(10, 10, 'aaa', unreadable: true), $unread]);

		$this->assertEquals(new MatchResult(null, []), $matcher->match([self::row(1, 1, 'aaa')]));
	}
}
