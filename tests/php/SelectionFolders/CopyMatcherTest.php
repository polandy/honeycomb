<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\CopyMatcher;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\MatchRule;
use PHPUnit\Framework\TestCase;

/** The lookup of an original by DocumentID, then content hash, then EXIF (SELFOLDERS-002, ADR 0105). */
final class CopyMatcherTest extends TestCase {
	private static function key(string $number = '3107', ?string $subSec = null): ExifKey {
		return new ExifKey('2009:05:01 10:00:00', $subSec, '2051234', $number);
	}

	/** A read row of a picture. */
	private static function row(int $fileId, int $pictureId, ?string $hash = null, ?ExifKey $exif = null, DocumentIds $ids = new DocumentIds(), string $role = FileRow::RENDERED, bool $unreadable = false): FileRow {
		return FileRow::listed($fileId, FileRow::LIBRARY, $pictureId, null, "/Photos/$fileId.jpg", 10, 'e' . $fileId, $role)
			->withRead($ids, $exif, $hash, $unreadable);
	}

	// spec: SELFOLDERS-002.1
	public function testDocumentIdMatchesFirstThroughTheSidecarOfTheOriginal(): void {
		$matcher = new CopyMatcher([
			self::row(10, 10),
			self::row(11, 10, role: FileRow::SIDECAR, ids: new DocumentIds(['did:original'])),
			self::row(20, 20, exif: self::key()),
		]);

		$match = $matcher->match([self::row(1, 1, 'x', self::key(), new DocumentIds(['did:export'], ['did:original']))]);

		$this->assertSame(MatchRule::DocumentId, $match->rule);
		$this->assertSame([10], $match->pictures);
	}

	// spec: SELFOLDERS-002.1
	public function testALibraryPicturesSourceIdIsNoKey(): void {
		$matcher = new CopyMatcher([self::row(10, 10, ids: new DocumentIds(['did:other'], ['did:original']))]);

		$this->assertNull($matcher->match([self::row(1, 1, ids: new DocumentIds([], ['did:original']))])->rule);
	}

	// spec: SELFOLDERS-002.2
	public function testTheContentHashMatchesSecond(): void {
		$matcher = new CopyMatcher([self::row(10, 10, 'aaa'), self::row(20, 20, 'bbb', self::key())]);

		$match = $matcher->match([self::row(1, 1, 'aaa', self::key())]);

		$this->assertSame(MatchRule::ContentHash, $match->rule);
		$this->assertSame([10], $match->pictures);
	}

	// spec: SELFOLDERS-002.3
	public function testExifMatchesThirdOnlyWithTheWholeKey(): void {
		$matcher = new CopyMatcher([self::row(10, 10, 'aaa', self::key('3107', '12'))]);

		$this->assertEquals([MatchRule::Exif, [10]], [$matcher->match([self::row(1, 1, 'bbb', self::key())])->rule, $matcher->match([self::row(1, 1, 'bbb', self::key())])->pictures]);
		$this->assertNull($matcher->match([self::row(1, 1, 'bbb', null)])->rule);
		$this->assertNull($matcher->match([self::row(1, 1, 'bbb', self::key('3107', '13'))])->rule);
	}

	// spec: SELFOLDERS-002.9
	public function testARuleThatFindsTwoPicturesStopsTheMatch(): void {
		$matcher = new CopyMatcher([self::row(10, 10, 'aaa', self::key()), self::row(20, 20, 'zzz', self::key()), self::row(30, 30, 'bbb')]);

		$match = $matcher->match([self::row(1, 1, 'bbb', self::key())]);

		$this->assertSame(MatchRule::ContentHash, $match->rule);
		$exifOnly = $matcher->match([self::row(1, 1, 'ccc', self::key())]);
		$this->assertSame(MatchRule::Exif, $exifOnly->rule);
		$this->assertSame([10, 20], $exifOnly->pictures);
	}

	// spec: SELFOLDERS-002.9
	public function testADocumentIdInTwoPicturesIsAmbiguousAndNoLaterRuleIsAsked(): void {
		$ids = new DocumentIds(['did:a']);
		$matcher = new CopyMatcher([self::row(10, 10, 'aaa', ids: $ids), self::row(20, 20, 'bbb', ids: $ids)]);

		$match = $matcher->match([self::row(1, 1, 'aaa', ids: new DocumentIds([], ['did:a']))]);

		$this->assertSame(MatchRule::DocumentId, $match->rule);
		$this->assertSame([10, 20], $match->pictures);
	}

	// spec: SELFOLDERS-002.10
	public function testSeveralFilesOfOneHashAreAllFound(): void {
		$matcher = new CopyMatcher([self::row(10, 10, 'aaa'), self::row(20, 20, 'aaa')]);

		$this->assertSame([10, 20], $matcher->match([self::row(1, 1, 'aaa')])->pictures);
	}

	// spec: SELFOLDERS-002.12
	public function testTheMembersOfOnePictureAreOneOriginal(): void {
		$matcher = new CopyMatcher([self::row(10, 10, 'aaa', self::key()), self::row(11, 10, 'raw', self::key(), role: FileRow::RAW)]);

		$this->assertSame([10], $matcher->match([self::row(1, 1, 'zzz', self::key())])->pictures);
	}

	// spec: SELFOLDERS-002.18
	public function testAnUnreadableOrUnreadLibraryFileIsNoOriginal(): void {
		$unread = FileRow::listed(20, FileRow::LIBRARY, 20, null, '/P/b.jpg', 10, 'e', FileRow::RENDERED);
		$matcher = new CopyMatcher([self::row(10, 10, 'aaa', unreadable: true), $unread]);

		$this->assertNull($matcher->match([self::row(1, 1, 'aaa')])->rule);
		$this->assertSame([], $matcher->match([self::row(1, 1, 'aaa')])->pictures);
	}
}
