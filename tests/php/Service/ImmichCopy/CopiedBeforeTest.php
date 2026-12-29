<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** A picture whose verified copy lies at another path than the one now planned (IMMICH-008.32). */
final class CopiedBeforeTest extends TestCase {
	use CopiesFromImmich;

	private const string SIDECAR = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta>';
	private const string EARLIER = 'Photos/2026/07_Juli/Trip/20260731-101500_Trip_1234';

	#[\Override]
	protected function setUp(): void {
		$this->setUpCopy();
		$this->asset(self::RAW, 'DSCF1234.RAF', 'raw bytes of the shot');
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot');
	}

	// spec: IMMICH-008.32
	public function testTheCheckNamesTheEarlierCopyBesideWhatTheNewNameHolds(): void {
		$this->copyPair();
		$this->putFile('Photos/Zoo/pair.RAF', 'someone else\'s raw');

		$this->assertSame(['state' => 'new', 'suffix' => null, 'suffixState' => null, 'before' => self::EARLIER . '.RAF'], $this->checkPair('fresh'));
		$this->assertSame(['state' => 'conflict', 'suffix' => 2, 'suffixState' => 'new', 'before' => self::EARLIER . '.RAF'], $this->checkPair('pair'));
	}

	// spec: IMMICH-008.32
	public function testAPictureIdenticalAtItsNewNameIsIdenticalNotCopiedBefore(): void {
		$this->copyPair();
		$this->putFile('Photos/Zoo/pair.RAF', 'raw bytes of the shot');
		$this->putFile('Photos/Zoo/pair.JPG', 'jpeg bytes of the shot');

		$this->assertSame(['state' => 'identical', 'suffix' => null, 'suffixState' => null], $this->checkPair('pair'));
	}

	// spec: IMMICH-008.32
	public function testAnOriginalReplacedInImmichSinceIsCopiedAgain(): void {
		$this->copyPair();
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'JPEG BYTES OF THE SHOT');

		$this->assertArrayNotHasKey('before', $this->checkPair('fresh', 'JPEG BYTES OF THE SHOT'));
		$this->assertSame('verified', $this->copyBefore()['status']);
		$this->assertSame('JPEG BYTES OF THE SHOT', $this->bytes['Photos/Zoo/pair.JPG']);
		$this->assertSame($this->ids['Photos/Zoo/pair.JPG'], $this->copyRecords->rows['alice/alice-phone/' . self::JPEG]->fileId);
	}

	/** @return array<string, array{\Closure(self): void}> what happened to the earlier copy */
	public static function lost(): array {
		return [
			'one file is gone' => [static function (self $test): void {
				unset($test->bytes[self::EARLIER . '.JPG'], $test->ids[self::EARLIER . '.JPG']);
			}],
			'one file was edited' => [static function (self $test): void {
				$test->bytes[self::EARLIER . '.JPG'] = 'JPEG BYTES of the shot';
			}],
			'one member has no record' => [static function (self $test): void {
				unset($test->copyRecords->rows['alice/alice-phone/' . self::JPEG]);
			}],
			'its sidecar was never written' => [static function (self $test): void {
				$row = $test->copyRecords->rows['alice/alice-phone/' . self::JPEG];
				$test->copyRecords->rows['alice/alice-phone/' . self::JPEG] = new CopyRecord($row->assetId, $row->pictureId, CopyRecord::AWAITS_SIDECAR, $row->fileId, $row->size, $row->checksum, $row->etag, false);
			}],
		];
	}

	/** @param \Closure(self): void $lose */
	#[DataProvider('lost')]
	// spec: IMMICH-008.32
	public function testACopyThatNoLongerHoldsWholeIsNoCopyBeforeAndIsCopiedAgain(\Closure $lose): void {
		$this->copyPair();
		$lose($this);

		$this->assertSame(['state' => 'new', 'suffix' => null, 'suffixState' => null], $this->checkPair('fresh'));
		$answer = $this->copyBefore();

		$this->assertSame(['verified', 'Photos/Zoo', ['pair.RAF', 'pair.JPG']], [$answer['status'], $answer['folder'], $answer['files']]);
	}

	// spec: IMMICH-008.32
	public function testADecisionSentAlongIsWrittenOnlyWhenTheEarlierCopyIsGone(): void {
		$this->copyPair();
		$held = $this->copyBefore(sidecar: self::SIDECAR);
		$paths = $this->filePaths();
		unset($this->bytes[self::EARLIER . '.JPG'], $this->ids[self::EARLIER . '.JPG']);

		$copied = $this->copyBefore(sidecar: self::SIDECAR);

		$this->assertSame(['identical', 'verified'], [$held['status'], $copied['status']]);
		$this->assertSame([self::EARLIER . '.JPG', self::EARLIER . '.RAF'], $paths);
		$this->assertSame(self::SIDECAR, $this->bytes['Photos/Zoo/pair.RAF.xmp']);
	}

	// spec: IMMICH-008.32
	public function testTheRunCountsTheEarlierCopyWithoutCopyingAndItCanLeaveImmich(): void {
		$this->copyPair();
		$this->renames = [];
		$this->copyRecords->markRemoved('alice', 'alice-phone', [self::RAW, self::JPEG], 1);

		$answer = $this->copyBefore();

		$this->assertSame(['status' => 'identical', 'folder' => dirname(self::EARLIER), 'files' => ['20260731-101500_Trip_1234.RAF', '20260731-101500_Trip_1234.JPG'], 'suffix' => null], $answer);
		$this->assertSame([], $this->renames);
		$this->assertSame([self::EARLIER . '.JPG', self::EARLIER . '.RAF'], $this->filePaths());
		$rows = array_values($this->copyRecords->rows);
		$this->assertSame([[2, null], [2, null]], array_map(static fn ($row): array => [$row->members, $row->removedAt], $rows), 'a photo back in Immich can be removed again');
	}

	// spec: IMMICH-008.33
	public function testCopyAgainCopiesUnderTheNewNameAndLeavesTheEarlierCopy(): void {
		$this->copyPair();

		$answer = $this->copyBefore(false);

		$this->assertSame(['verified', 'Photos/Zoo'], [$answer['status'], $answer['folder']]);
		$this->assertCount(4, $this->filePaths());
		$this->assertSame($this->ids['Photos/Zoo/pair.RAF'], $this->copyRecords->rows['alice/alice-phone/' . self::RAW]->fileId);
	}

	// spec: IMMICH-008.25
	public function testACheckWithAMalformedAssetIdIsRefused(): void {
		$this->expectExceptionObject(InvalidRequestException::because(Reason::BadValue, 'an asset id must be an Immich id'));

		$this->checker()->check($this->alice(), $this->connection(), ['target' => '/Photos', 'pictures' => [['folder' => '', 'name' => 'a', 'files' => [['assetId' => 'x', 'extension' => 'JPG', 'size' => 1, 'checksum' => self::checksumOf('a')]]]]]);
	}

	private function copyPair(): void {
		$this->assertSame('verified', $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']])['status']);
	}

	/** @return array<string, mixed> the check's answer for the pair under the name in `Photos/Zoo` */
	private function checkPair(string $name, string $jpeg = 'jpeg bytes of the shot'): array {
		$files = [
			['assetId' => self::RAW, 'extension' => 'RAF', 'size' => 21, 'checksum' => self::checksumOf('raw bytes of the shot')],
			['assetId' => self::JPEG, 'extension' => 'JPG', 'size' => strlen($jpeg), 'checksum' => self::checksumOf($jpeg)],
		];
		return $this->checker()->check($this->alice(), $this->connection(), ['target' => '/Photos', 'pictures' => [['folder' => 'Zoo', 'name' => $name, 'files' => $files, 'sidecar' => null]]])['pictures'][0];
	}

	/** @return array<string, mixed> the copy's answer for the pair sent as copied before, or to copy again */
	private function copyBefore(bool $before = true, ?string $sidecar = null): array {
		return $this->copier()->copyPicture($this->alice(), $this->connection(), [
			'target' => '/Photos',
			'picture' => ['folder' => 'Zoo', 'name' => 'pair', 'files' => [['assetId' => self::RAW, 'extension' => 'RAF'], ['assetId' => self::JPEG, 'extension' => 'JPG']], 'sidecar' => $sidecar === null ? null : 'RAF.xmp'],
			'sidecar' => $sidecar === null ? null : base64_encode($sidecar),
			'conflict' => 'suffix',
			'before' => $before,
		]);
	}
}
