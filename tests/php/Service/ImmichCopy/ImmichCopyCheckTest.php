<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichException;
use PHPUnit\Framework\TestCase;

final class ImmichCopyCheckTest extends TestCase {
	use CopiesFromImmich;

	#[\Override]
	protected function setUp(): void {
		$this->setUpCopy();
	}

	/** @return array{folder: string, name: string, files: list<array{extension: string, size: int, checksum: string}>, sidecar: ?string} */
	private static function picture(string $name, string $bytes, ?string $sidecar = null): array {
		return ['folder' => '2026/Trip', 'name' => $name, 'files' => [['extension' => 'JPG', 'size' => strlen($bytes), 'checksum' => self::checksumOf($bytes)]], 'sidecar' => $sidecar];
	}

	// spec: IMMICH-008.11
	public function testItTellsNewIdenticalAndConflictAndTheNextSuffixThatIsFree(): void {
		$this->putFile('Photos/2026/Trip/same.JPG', 'the photo');
		$this->putFile('Photos/2026/Trip/other.JPG', 'another photo');
		$this->putFile('Photos/2026/Trip/other-2.JPG', 'a third photo');
		$this->putFile('Photos/2026/Trip/again.JPG', 'another photo');
		$this->putFile('Photos/2026/Trip/again-2.JPG', 'the photo');
		$this->putFile('Photos/2026/Trip/side.JPG.xmp', '<x:xmpmeta/>');

		$answer = $this->checker()->check($this->alice(), $this->connection(), ['target' => '/Photos', 'pictures' => [
			self::picture('fresh', 'the photo'),
			self::picture('same', 'the photo'),
			self::picture('other', 'the photo'),
			self::picture('again', 'the photo'),
			self::picture('side', 'the photo', 'JPG.xmp'),
		]]);

		$this->assertSame(['writable' => true, 'pictures' => [
			['state' => 'new', 'suffix' => null, 'suffixState' => null],
			['state' => 'identical', 'suffix' => null, 'suffixState' => null],
			['state' => 'conflict', 'suffix' => 3, 'suffixState' => 'new'],
			['state' => 'conflict', 'suffix' => 2, 'suffixState' => 'identical'],
			['state' => 'conflict', 'suffix' => 2, 'suffixState' => 'new'],
		]], $answer);
	}

	// spec: IMMICH-008.11
	public function testATargetThatDoesNotExistYetHoldsNothingAndIsWritableWhereItsParentIs(): void {
		$this->dirs['Shared'] = true;
		$this->lockedDirs['Shared'] = true;

		$open = $this->checker()->check($this->alice(), $this->connection(), ['target' => '/Photos/New', 'pictures' => [self::picture('fresh', 'x')]]);
		$shared = $this->checker()->check($this->alice(), $this->connection(), ['target' => '/Shared/Family', 'pictures' => []]);

		$this->assertSame(['writable' => true, 'pictures' => [['state' => 'new', 'suffix' => null, 'suffixState' => null]]], $open);
		$this->assertFalse($shared['writable']);
	}

	// spec: IMMICH-008.25
	public function testAMemberWithoutItsChecksumIsRefused(): void {
		try {
			$this->checker()->check($this->alice(), $this->connection(), ['target' => '/Photos', 'pictures' => [['folder' => '', 'name' => 'a', 'files' => [['extension' => 'JPG', 'size' => 1, 'checksum' => 'short']]]]]);
			$this->fail('A member without a checksum was taken');
		} catch (InvalidRequestException $refused) {
			$this->assertSame(Reason::BadValue, $refused->reason);
		}
	}

	// spec: IMMICH-008.2
	public function testFactsReadTheLocalCaptureTimeTheCameraAndTheMotionPartOfALivePhoto(): void {
		$this->asset(self::STILL, 'IMG_4402.HEIC', 'still', motion: self::MOTION);
		$this->asset(self::MOTION, 'IMG_4402.MOV', 'motion video', type: 'VIDEO');

		$facts = array_map(static fn ($each): array => $each->toArray(), $this->facts()->of($this->connection(), [self::STILL]));

		$this->assertSame([
			self::STILL => ['assetId' => self::STILL, 'name' => 'IMG_4402.HEIC', 'size' => 5, 'checksum' => self::checksumOf('still'), 'takenAt' => 1_785_492_900, 'make' => 'FUJIFILM', 'model' => 'X-T5', 'kind' => 'live', 'motionId' => self::MOTION],
			self::MOTION => ['assetId' => self::MOTION, 'name' => 'IMG_4402.MOV', 'size' => 12, 'checksum' => self::checksumOf('motion video'), 'takenAt' => 1_785_492_900, 'make' => 'FUJIFILM', 'model' => 'X-T5', 'kind' => 'video', 'motionId' => null],
		], $facts);
	}

	// spec: IMMICH-008.2
	public function testAnAssetWithoutChecksumDoesNotFitTheVersion(): void {
		$this->asset(self::STILL, 'IMG_4402.HEIC', 'still');
		unset($this->assets[self::STILL]['checksum']);

		try {
			$this->facts()->of($this->connection(), [self::STILL]);
			$this->fail('An asset without checksum was taken');
		} catch (ImmichException $refused) {
			$this->assertSame(ImmichError::Version, $refused->error);
		}
	}
}
