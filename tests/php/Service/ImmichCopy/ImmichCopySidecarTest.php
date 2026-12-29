<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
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
	}

	// spec: IMMICH-008.28
	public function testACopyWhoseSidecarFollowsNamesTheFileAndRecordsNothingYet(): void {
		$answer = $this->copyJpeg();

		$this->assertSame(['verified', ['20260731-101500_Trip_1234.JPG', '20260731-101500_Trip_1234.JPG.xmp'], $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['files'], $answer['awaitsSidecar'] ?? null]);
		$this->assertSame([self::NAME . '.JPG'], $this->filePaths());
		$this->assertSame([], $this->copyRecords->rows);
		$this->assertSame('kept', $this->removalState(), 'nothing may leave Immich before the sidecar is there');
		$this->assertSame(Flag::Picked, $this->flagRows->rows[$this->ids[self::NAME . '.JPG']]->flag);
	}

	// spec: IMMICH-008.28
	public function testAskedAgainWithTheSidecarThereItIsIdenticalAndRecorded(): void {
		$this->copyJpeg();
		$this->putFile(self::NAME . '.JPG.xmp', self::SIDECAR);

		$answer = $this->copyJpeg();

		$this->assertSame(['status' => 'identical', 'folder' => 'Photos/2026/07_Juli/Trip', 'files' => ['20260731-101500_Trip_1234.JPG', '20260731-101500_Trip_1234.JPG.xmp'], 'suffix' => null], $answer);
		$this->assertCount(1, $this->copyRecords->rows);
		$this->assertSame(self::SIDECAR, $this->bytes[self::NAME . '.JPG.xmp'], 'a sidecar already there is never written over');
	}

	/** @return array<string, array{?string}> what a broken run left at the sidecar's name */
	public static function unfinished(): array {
		return ['no sidecar' => [null], 'an empty one' => [''], 'half of one' => [substr(self::SIDECAR, 0, 150)]];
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
		$this->assertSame([], $this->copyRecords->rows);
	}

	// spec: IMMICH-008.29
	public function testTheSameOriginalPlacedWhileTheBytesStreamedAwaitsItsSidecarToo(): void {
		$this->immichRoute('GET /assets/' . self::JPEG . '/original', function (): array {
			$this->putFile(self::NAME . '.JPG', self::BYTES);
			return [200, self::stream(self::BYTES), 'application/octet-stream'];
		});

		$answer = $this->copyJpeg();

		$this->assertSame(['identical', $this->ids[self::NAME . '.JPG']], [$answer['status'], $answer['awaitsSidecar'] ?? null]);
		$this->assertSame([], $this->copyRecords->rows);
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
		$this->assertCount($awaited ? 0 : 1, $this->copyRecords->rows);
		$this->assertSame($flag, $this->flagRows->rows[$fileId]->flag);
	}

	/** @return array<string, mixed> the answer for the JPEG alone, its sidecar named without bytes */
	private function copyJpeg(): array {
		return $this->copier()->copyPicture($this->alice(), $this->connection(), [
			'target' => '/Photos',
			'picture' => ['folder' => '2026/07_Juli/Trip', 'name' => '20260731-101500_Trip_1234', 'files' => [['assetId' => self::JPEG, 'extension' => 'JPG']], 'sidecar' => 'JPG.xmp'],
			'sidecar' => null,
			'conflict' => 'suffix',
		]);
	}

	/** What a removal asked right now answers for the asset. */
	private function removalState(): string {
		return $this->remover()->remove($this->alice(), $this->connection(), [self::JPEG])['results'][0]['state'];
	}
}
