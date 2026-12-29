<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The copy of a JPEG alone whose sidecar the browser writes after it, from the placed file (IMMICH-008.28, .29). */
final class ImmichCopySidecarTest extends TestCase {
	use CopiesFromImmich;

	private const string NAME = 'Photos/2026/07_Juli/Trip/20260731-101500_Trip_1234';
	private const string BYTES = 'jpeg bytes of the shot';
	private const string SIDECAR = '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';

	#[\Override]
	protected function setUp(): void {
		$this->setUpCopy();
		$this->asset(self::JPEG, 'DSCF1234.JPG', self::BYTES);
		$this->decide(self::JPEG, Flag::Picked, false);
		$this->immichRoute('DELETE /assets', static fn (): array => [204, '', 'application/json']);
	}

	// spec: IMMICH-008.28
	public function testACopyWhoseSidecarFollowsNamesTheFileAndMayNotLeaveImmichYet(): void {
		$answer = $this->copyJpeg();

		$this->assertSame(['verified', ['20260731-101500_Trip_1234.JPG', '20260731-101500_Trip_1234.JPG.xmp'], $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['files'], $answer['awaitsSidecar'] ?? null]);
		$this->assertSame([self::NAME . '.JPG'], $this->filePaths());
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal(), 'nothing may leave Immich before the sidecar is there');
		$this->assertSame([], $this->flagRows->rows, 'a flag row honeycomb wrote would pass for a decision in Nextcloud');
	}

	// spec: IMMICH-008.28
	public function testAskedAgainWithTheSidecarThereItIsIdenticalAndRecorded(): void {
		$this->copyJpeg();
		$this->putFile(self::NAME . '.JPG.xmp', self::SIDECAR);

		$answer = $this->copyJpeg(written: true);

		$this->assertSame(['status' => 'identical', 'folder' => 'Photos/2026/07_Juli/Trip', 'files' => ['20260731-101500_Trip_1234.JPG', '20260731-101500_Trip_1234.JPG.xmp'], 'suffix' => null], $answer);
		$this->assertCount(1, $this->copyRecords->rows);
		$this->assertSame(self::SIDECAR, $this->bytes[self::NAME . '.JPG.xmp'], 'a sidecar already there is never written over');
		$this->assertSame(Flag::Picked, $this->flagRows->rows[$this->ids[self::NAME . '.JPG']]->flag);
		$this->assertSame(['state' => 'removed'], $this->removal());
	}

	/** @return array<string, array{?bool, ?Flag}> what the browser says of the sidecar found at the awaited name, and the flag of the file's row */
	public static function askedAgain(): array {
		return ['a later run, which does not know' => [null, Flag::Picked], 'another program wrote it' => [false, null]];
	}

	// spec: IMMICH-008.29, IMMICH-008.30
	#[DataProvider('askedAgain')]
	public function testARetryAfterTheSidecarWasWrittenCarriesTheFlagUnlessAnotherProgramWroteIt(?bool $written, ?Flag $flag): void {
		$this->copyJpeg();
		$this->putFile(self::NAME . '.JPG.xmp', self::SIDECAR);

		$answer = $this->copyJpeg($written);

		$this->assertArrayNotHasKey('awaitsSidecar', $answer);
		$this->assertSame($flag, ($this->flagRows->rows[$this->ids[self::NAME . '.JPG']] ?? null)?->flag);
		$this->assertSame(['state' => 'removed'], $this->removal());
	}

	// spec: IMMICH-008.29
	public function testAPhotoNoLongerDecidedStillAwaitsAWholeSidecarForItsCutShortOne(): void {
		$this->copyJpeg();
		$this->putFile(self::NAME . '.JPG.xmp', '<?xpa');

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame([$this->ids[self::NAME . '.JPG'], $this->ids[self::NAME . '.JPG.xmp']], [$answer['awaitsSidecar'] ?? null, $answer['replacesSidecar']['fileId'] ?? null]);
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());
	}

	// spec: IMMICH-008.29
	public function testAPhotoNoLongerDecidedWithoutASidecarIsOwedNone(): void {
		$this->copyJpeg();

		$this->assertArrayNotHasKey('awaitsSidecar', $this->copyPicture([[self::JPEG, 'JPG']]));
		$this->assertSame(['state' => 'removed'], $this->removal());
	}

	// spec: IMMICH-008.29
	public function testAPairWhoseJpegIsOwedItsSidecarAwaitsItAndThenCarriesTheFlagToTheJpegAlone(): void {
		$this->asset(self::RAW, 'DSCF1234.RAF', 'raw');
		$this->putFile(self::NAME . '.RAF', 'raw');
		$this->copyJpeg();
		$pair = [[self::RAW, 'RAF'], [self::JPEG, 'JPG']];

		$answer = $this->copyPicture($pair, sidecar: self::SIDECAR);

		$this->assertSame(['identical', $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['awaitsSidecar'] ?? null]);
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());

		$this->putFile(self::NAME . '.JPG.xmp', self::SIDECAR);
		$this->assertArrayNotHasKey('awaitsSidecar', $this->copyPicture($pair, sidecar: self::SIDECAR));
		$this->assertSame([$this->ids[self::NAME . '.JPG']], array_keys($this->flagRows->rows));
		$this->assertSame(['state' => 'removed'], $this->removal());
	}

	// spec: IMMICH-008.30
	public function testAPhotoOwedItsSidecarButFlaggedOtherwiseInNextcloudSinceKeepsThatDecision(): void {
		$this->copyJpeg();
		$this->flagRows->save([new FileFlag($this->ids[self::NAME . '.JPG'], Flag::Rejected, false, 1, 'alice')]);

		$this->assertArrayNotHasKey('awaitsSidecar', $this->copyJpeg());
		$this->assertSame(Flag::Rejected, $this->flagRows->rows[$this->ids[self::NAME . '.JPG']]->flag);
	}

	/** @return array<string, array{string, ?string}> the older sidecar beside the photo, and what a broken run left at the photo's own */
	public static function owed(): array {
		return ['that of its RAW' => ['.RAF.xmp', null], 'a shared one' => ['.xmp', null], 'that of its RAW and a cut-short own' => ['.RAF.xmp', '<?xpa']];
	}

	// spec: IMMICH-008.29
	#[DataProvider('owed')]
	public function testAPhotoPlacedBesideAnOlderSidecarStillAwaitsItsOwnInALaterRun(string $older, ?string $left): void {
		$this->putFile(self::NAME . '.RAF', 'raw');
		$this->putFile(self::NAME . $older, self::SIDECAR);
		$this->copyJpeg();
		if ($left !== null) {
			$this->putFile(self::NAME . '.JPG.xmp', $left);
		}

		$answer = $this->copyJpeg();

		$this->assertSame(['identical', $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['awaitsSidecar'] ?? null]);
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());
	}

	// spec: IMMICH-008.30
	public function testASidecarTheRunDidNotWriteKeepsTheFlagRowAsItIs(): void {
		$this->putFile(self::NAME . '.JPG', self::BYTES);
		$this->putFile(self::NAME . '.JPG.xmp', self::SIDECAR);

		$this->copyJpeg();

		$this->assertCount(1, $this->copyRecords->rows);
		$this->assertSame([], $this->flagRows->rows);
	}

	// spec: IMMICH-008.29
	public function testADecisionChangedInImmichAfterABrokenRunStillAwaitsItsSidecar(): void {
		$this->copyJpeg();
		$this->decide(self::JPEG, Flag::Rejected, false);

		$this->assertArrayHasKey('awaitsSidecar', $this->copyJpeg());
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());
	}

	// spec: IMMICH-008.29
	public function testAnEarlierRecordGoesWhileTheSidecarIsMissing(): void {
		$this->putFile(self::NAME . '.JPG', self::BYTES);
		$fileId = $this->ids[self::NAME . '.JPG'];
		$this->copyRecords->put('alice', 'alice-phone', [new CopyRecord(self::JPEG, self::JPEG, 1, $fileId, strlen(self::BYTES), self::checksumOf(self::BYTES), self::etagOf(self::BYTES), false)], 1);

		$this->copyJpeg();

		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());
	}

	/** @return array<string, array{?string}> what a broken run left at the sidecar's name */
	public static function unfinished(): array {
		return ['no sidecar' => [null], 'an empty one' => [''], 'zeros' => ["\0\0\0\0"], 'its first bytes' => ['<?xpa'], 'half of one' => [substr(self::SIDECAR, 0, 150)], 'all but its end' => [substr(self::SIDECAR, 0, -6)]];
	}

	// spec: IMMICH-008.29
	#[DataProvider('unfinished')]
	public function testAJpegABrokenRunLeftWithoutAWholeSidecarStillAwaitsIt(?string $left): void {
		$this->copyJpeg();
		if ($left !== null) {
			$this->putFile(self::NAME . '.JPG.xmp', $left);
		}

		$answer = $this->copyJpeg();

		$this->assertSame(['identical', $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['awaitsSidecar'] ?? null]);
		$this->assertSame($left === null ? null : ['fileId' => $this->ids[self::NAME . '.JPG.xmp'], 'etag' => self::etagOf($left), 'size' => strlen($left)], $answer['replacesSidecar'] ?? null);
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());
	}

	/** @return array<string, array{string, string}> the other file's name after the photo's base name, and its bytes */
	public static function others(): array {
		return [
			'another program\'s packet in UTF-16' => ['.JPG.xmp', "\xFF\xFE<\0x\0:\0"],
			'one over the limit' => ['.JPG.xmp', str_repeat('x', SidecarLimits::MAX_BYTES + 1)],
			'one shared by the picture' => ['.xmp', self::SIDECAR],
			'one shared, its extension in capitals' => ['.XMP', self::SIDECAR],
			'that of its RAW' => ['.RAF.xmp', self::SIDECAR],
		];
	}

	// spec: IMMICH-008.30
	#[DataProvider('others')]
	public function testAnIdenticalPhotoWithAnotherSidecarOfItsPictureGetsNoneAndIsRecorded(string $suffix, string $bytes): void {
		$this->putFile(self::NAME . '.JPG', self::BYTES);
		$this->putFile(self::NAME . '.RAF', 'raw');
		$this->putFile(self::NAME . $suffix, $bytes);

		$answer = $this->copyJpeg();

		$this->assertSame(['identical', false], [$answer['status'], isset($answer['awaitsSidecar'])]);
		$this->assertCount(1, $this->copyRecords->rows);
	}

	/** @return array<string, array{string}> the name of a sidecar that is not the photo's */
	public static function strangers(): array {
		return ['of a file that is gone' => [self::NAME . '.NEF.xmp'], 'of a longer name' => [self::NAME . '-2.JPG.xmp'], 'of another photo' => ['Photos/2026/07_Juli/Trip/other.xmp']];
	}

	// spec: IMMICH-008.29
	#[DataProvider('strangers')]
	public function testASidecarOfAnotherPictureIsNotTakenForItsOwn(string $path): void {
		$this->putFile(self::NAME . '.JPG', self::BYTES);
		$this->putFile($path, self::SIDECAR);

		$this->assertArrayHasKey('awaitsSidecar', $this->copyJpeg());
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());
	}

	// spec: IMMICH-008.28
	public function testANewJpegBesideARawMovedEarlierAwaitsItsOwnSidecar(): void {
		$this->putFile(self::NAME . '.RAF', 'raw');
		$this->putFile(self::NAME . '.RAF.xmp', self::SIDECAR);

		$answer = $this->copyJpeg();

		$this->assertSame(['verified', $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['awaitsSidecar'] ?? null]);
	}

	// spec: IMMICH-008.29
	public function testTheSameOriginalPlacedWhileTheBytesStreamedAwaitsItsSidecarToo(): void {
		$this->immichRoute('GET /assets/' . self::JPEG . '/original', function (): array {
			$this->putFile(self::NAME . '.JPG', self::BYTES);
			return [200, self::stream(self::BYTES), 'application/octet-stream'];
		});

		$answer = $this->copyJpeg();

		$this->assertSame(['identical', $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['awaitsSidecar'] ?? null]);
		$this->assertSame(['state' => 'kept', 'reason' => 'notCopied'], $this->removal());
	}

	/** @return array<string, array{Flag, bool}> the flag of the file's row and whether a sidecar is awaited */
	public static function rows(): array {
		return ['another flag' => [Flag::Rejected, false], 'the same flag' => [Flag::Picked, true], 'a flag taken back' => [Flag::Unflagged, true]];
	}

	// spec: IMMICH-008.30
	#[DataProvider('rows')]
	public function testAnIdenticalFileFlaggedOtherwiseInNextcloudKeepsItsDecision(Flag $flag, bool $awaited): void {
		$this->putFile(self::NAME . '.JPG', self::BYTES);
		$fileId = $this->ids[self::NAME . '.JPG'];
		$this->flagRows->save([new FileFlag($fileId, $flag, false, 1, 'alice')]);

		$answer = $this->copyJpeg();

		$this->assertSame($awaited, isset($answer['awaitsSidecar']));
		$this->assertSame($awaited ? 'kept' : 'removed', $this->removal()['state']);
		$this->assertSame($flag, $this->flagRows->rows[$fileId]->flag);
	}

	/** @return array<string, mixed> the answer for the JPEG alone, its sidecar named without bytes, `written` as the browser tells it, null for a first request */
	private function copyJpeg(?bool $written = null): array {
		return $this->copier()->copyPicture($this->alice(), $this->connection(), [
			'target' => '/Photos',
			'picture' => ['folder' => '2026/07_Juli/Trip', 'name' => '20260731-101500_Trip_1234', 'files' => [['assetId' => self::JPEG, 'extension' => 'JPG']], 'sidecar' => 'JPG.xmp'],
			'sidecar' => null,
			'conflict' => 'suffix',
			...($written === null ? [] : ['sidecarWritten' => $written]),
		]);
	}

	/** @return array{state: string, reason?: string} what a removal asked right now answers for the asset */
	private function removal(): array {
		return array_diff_key($this->remover()->remove($this->alice(), $this->connection(), [self::JPEG])['results'][0], ['assetId' => true]);
	}
}
