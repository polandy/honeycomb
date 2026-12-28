<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Service\ImmichCopy\PartFiles;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ImmichCopyTest extends TestCase {
	use CopiesFromImmich;

	private const string FOLDER = 'Photos/2026/07_Juli/Trip';
	private const string NAME = 'Photos/2026/07_Juli/Trip/20260731-101500_Trip_1234';
	private const string SIDECAR = '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';

	#[\Override]
	protected function setUp(): void {
		$this->setUpCopy();
		$this->asset(self::RAW, 'DSCF1234.RAF', 'raw bytes of the shot');
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot');
	}

	// spec: IMMICH-008.12, IMMICH-008.14
	public function testItStreamsBothMembersOfAPairIntoPartsAndRenamesThemTogetherOnceVerified(): void {
		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$this->assertSame(['status' => 'verified', 'folder' => self::FOLDER, 'files' => ['20260731-101500_Trip_1234.RAF', '20260731-101500_Trip_1234.JPG'], 'suffix' => null], $answer);
		$this->assertSame([self::NAME . '.JPG', self::NAME . '.RAF'], $this->filePaths());
		$this->assertSame('raw bytes of the shot', $this->bytes[self::NAME . '.RAF']);
		$this->assertSame([
			'rename ' . self::FOLDER . '/.20260731-101500_Trip_1234.RAF.token001.honeycomb-part ' . self::NAME . '.RAF',
			'rename ' . self::FOLDER . '/.20260731-101500_Trip_1234.JPG.token001.honeycomb-part ' . self::NAME . '.JPG',
		], $this->renames);
		$this->assertSame([], $this->trashBin);
		$this->assertSame(['immich-copy', 'immich-copy'], array_column($this->recorder()->lines(), 'action'));
		$this->assertSame(['copied', 'copied'], array_column($this->recorder()->lines(), 'result'));
		$this->assertNotContains(0, array_column($this->recorder()->lines(), 'fileId'));
	}

	// spec: IMMICH-008.13
	public function testASizeOtherThanImmichsLeavesNothingUnderARealNameAndTrashesThePart(): void {
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot', size: 4096);

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame(['status' => 'failed', 'folder' => self::FOLDER, 'files' => [], 'suffix' => null, 'reason' => 'size'], $answer);
		$this->assertSame([], $this->filePaths());
		$this->assertSame([self::FOLDER . '/.20260731-101500_Trip_1234.JPG.token001.honeycomb-part'], $this->trashBin);
		$this->assertArrayNotHasKey(self::FOLDER, $this->dirs, 'the folders the copy created are removed again');
		$this->assertSame([['trash', 'trashed']], array_map(static fn (array $line): array => [$line['action'], $line['result']], $this->recorder()->lines()));
	}

	// spec: IMMICH-008.13
	public function testAFailedCopyKeepsACreatedFolderThatHoldsWhatTheUserCannotSee(): void {
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot', size: 4096);
		$this->folderCache()->holding = [self::folderId(self::FOLDER)];

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame('size', $answer['reason'] ?? null);
		$this->assertArrayHasKey(self::FOLDER, $this->dirs);
	}

	// spec: IMMICH-008.13
	public function testAChecksumOtherThanImmichsFailsThePictureAsChecksum(): void {
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot', checksum: self::checksumOf('other bytes'));

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame('checksum', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
		$this->assertSame([self::FOLDER . '/.20260731-101500_Trip_1234.JPG.token001.honeycomb-part'], $this->trashBin);
	}

	// spec: IMMICH-008.14
	public function testASecondMemberThatFailsItsChecksumLeavesNoMemberOfThePairBehind(): void {
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot', checksum: self::checksumOf('other bytes'));

		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$this->assertSame('checksum', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
		$this->assertSame([], $this->renames, 'no member got its name');
		$this->assertSame([self::FOLDER . '/.20260731-101500_Trip_1234.RAF.token001.honeycomb-part', self::FOLDER . '/.20260731-101500_Trip_1234.JPG.token001.honeycomb-part'], $this->trashBin);
	}

	// spec: IMMICH-008.14
	public function testASecondMemberWhoseRenameFailsTakesTheRenamedFirstToTheTrashBin(): void {
		$this->renameFailures[self::NAME . '.JPG'] = new NotPermittedException('read only');

		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$this->assertSame('noPermission', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
		$this->assertSame([self::FOLDER . '/.20260731-101500_Trip_1234.JPG.token001.honeycomb-part', self::NAME . '.RAF'], $this->trashBin);
	}

	// spec: IMMICH-008.15
	public function testAPartABrokenCopyLeftBehindGoesToTheTrashBinAndTheCopyIsWhole(): void {
		$this->putFile(self::FOLDER . '/.20260731-101500_Trip_1234.JPG.honeycomb-part', 'half of an earlier');

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame('verified', $answer['status']);
		$this->assertSame([self::FOLDER . '/.20260731-101500_Trip_1234.JPG.honeycomb-part'], $this->trashBin);
		$this->assertSame([self::NAME . '.JPG'], $this->filePaths());
		$this->assertSame('jpeg bytes of the shot', $this->bytes[self::NAME . '.JPG']);
	}

	// spec: IMMICH-008.18
	public function testAnIdenticalFileAtTheNameIsNotCopiedAgainAndCountsAsVerified(): void {
		$this->putFile(self::NAME . '.JPG', 'jpeg bytes of the shot');

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame(['status' => 'identical', 'folder' => self::FOLDER, 'files' => ['20260731-101500_Trip_1234.JPG'], 'suffix' => null], $answer);
		$this->assertNull($this->lastImmichBody('GET /assets/' . self::JPEG . '/original'));
		$this->assertSame([], $this->renames);
	}

	// spec: IMMICH-008.18
	public function testARerunAfterASuffixedCopyFindsTheIdenticalFileAtItsSuffix(): void {
		$this->putFile(self::NAME . '.JPG', 'someone else\'s photo');
		$this->copyPicture([[self::JPEG, 'JPG']]);
		$this->renames = [];

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame(['status' => 'identical', 'folder' => self::FOLDER, 'files' => ['20260731-101500_Trip_1234-2.JPG'], 'suffix' => 2], $answer);
		$this->assertSame([], $this->renames);
	}

	// spec: IMMICH-008.10
	public function testADifferentFileAtTheNameGetsTheNextSuffixAndIsNeverReplaced(): void {
		$this->putFile(self::NAME . '.JPG', 'someone else\'s photo');

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame(['status' => 'verified', 'folder' => self::FOLDER, 'files' => ['20260731-101500_Trip_1234-2.JPG'], 'suffix' => 2], $answer);
		$this->assertSame('someone else\'s photo', $this->bytes[self::NAME . '.JPG']);
		$this->assertSame('jpeg bytes of the shot', $this->bytes[self::NAME . '-2.JPG']);
	}

	// spec: IMMICH-008.10
	public function testSkipLeavesAConflictAloneAndCopiesNothing(): void {
		$this->putFile(self::NAME . '.RAF', 'someone else\'s raw');

		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']], 'skip');

		$this->assertSame(['status' => 'skipped', 'folder' => self::FOLDER, 'files' => [], 'suffix' => null], $answer);
		$this->assertSame([self::NAME . '.RAF'], $this->filePaths());
		$this->assertNull($this->lastImmichBody('GET /assets/' . self::RAW . '/original'));
	}

	// spec: IMMICH-008.16
	public function testANameAnotherClientTookWhileTheBytesStreamedGetsTheNextFreeSuffix(): void {
		$this->immichRoute('GET /assets/' . self::JPEG . '/original', function (): array {
			$this->putFile(self::NAME . '.JPG', 'uploaded meanwhile');
			return [200, self::stream('jpeg bytes of the shot'), 'application/octet-stream'];
		});

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame(['status' => 'verified', 'folder' => self::FOLDER, 'files' => ['20260731-101500_Trip_1234-2.JPG'], 'suffix' => 2], $answer);
		$this->assertSame('uploaded meanwhile', $this->bytes[self::NAME . '.JPG']);
	}

	// spec: IMMICH-008.16, IMMICH-008.18
	public function testTheSameOriginalAnEarlierRequestPlacedWhileTheBytesStreamedIsIdenticalNotASuffix(): void {
		$this->immichRoute('GET /assets/' . self::JPEG . '/original', function (): array {
			$this->putFile(self::NAME . '.JPG', 'jpeg bytes of the shot');
			return [200, self::stream('jpeg bytes of the shot'), 'application/octet-stream'];
		});

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame(['status' => 'identical', 'folder' => self::FOLDER, 'files' => ['20260731-101500_Trip_1234.JPG'], 'suffix' => null], $answer);
		$this->assertSame([self::FOLDER . '/.20260731-101500_Trip_1234.JPG.token001.honeycomb-part'], $this->trashBin);
		$this->assertSame([], $this->renames);
	}

	// spec: IMMICH-008.17
	public function testTheSidecarGoesAlongAndTheFlagAndKeepRawGoIntoTheNewFilesFlagRows(): void {
		$this->decide(self::JPEG, Flag::Picked, true);

		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']], sidecar: self::SIDECAR);

		$this->assertSame(['20260731-101500_Trip_1234.RAF', '20260731-101500_Trip_1234.JPG', '20260731-101500_Trip_1234.RAF.xmp'], $answer['files']);
		$this->assertSame(self::SIDECAR, $this->bytes[self::NAME . '.RAF.xmp']);
		$rows = array_values($this->flagRows->rows);
		$this->assertSame([$this->ids[self::NAME . '.RAF'], $this->ids[self::NAME . '.JPG']], array_map(static fn ($row): int => $row->fileId, $rows));
		$this->assertSame([[Flag::Picked, true, 'alice'], [Flag::Picked, true, 'alice']], array_map(static fn ($row): array => [$row->flag, $row->keepRaw, $row->updatedBy], $rows));
	}

	public function testAnUndecidedAssetWritesNoFlagRow(): void {
		$this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame([], $this->flagRows->rows);
	}

	// spec: IMMICH-008.19
	public function testAnAssetImmichNoLongerHoldsFailsAsGoneWithoutAWrite(): void {
		unset($this->assets[self::JPEG]);

		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$this->assertSame('gone', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
		$this->assertSame([], $this->trashBin);
	}

	// spec: IMMICH-008.19
	public function testAnOriginalImmichAnswersUnknownFailsAsGone(): void {
		$this->immichAnswers('GET /assets/' . self::JPEG . '/original', 404, ['message' => 'Not found']);

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame('gone', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
	}

	// spec: IMMICH-008.19
	public function testAnImmichThatStopsAnsweringFailsAsNoAnswerAndLeavesNoPart(): void {
		$this->immichDown('GET /assets/' . self::JPEG . '/original');

		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$this->assertSame('noAnswer', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
		$this->assertSame([self::FOLDER . '/.20260731-101500_Trip_1234.RAF.token001.honeycomb-part'], $this->trashBin);
	}

	// spec: IMMICH-008.19
	public function testAFullStorageFailsAsNoSpace(): void {
		$this->freeBytes = 4;

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame('noSpace', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
	}

	// spec: IMMICH-008.19
	public function testATargetThatTakesNoNewFileFailsAsNoPermission(): void {
		$this->dirs[self::FOLDER] = true;
		$this->lockedDirs[self::FOLDER] = true;

		$answer = $this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame('noPermission', $answer['reason'] ?? null);
		$this->assertSame([], $this->filePaths());
	}

	// spec: IMMICH-008.26
	public function testAKeyWithoutAssetDownloadIsRefusedWithTheScope(): void {
		$this->immichAnswers('GET /assets/' . self::JPEG . '/original', 403, ['message' => 'Missing required permission: asset.download']);

		try {
			$this->copyPicture([[self::JPEG, 'JPG']]);
			$this->fail('The copy went on without asset.download');
		} catch (ImmichException $refused) {
			$this->assertSame(ImmichError::Scope, $refused->error);
			$this->assertSame('asset.download', $refused->scope);
		}
		$this->assertSame([], $this->filePaths());
		$this->assertSame([], $this->trashBin);
	}

	/** @return array<string, array{0: array<string, mixed>, 1: Reason}> */
	public static function malformed(): array {
		$picture = ['folder' => 'a', 'name' => 'n', 'files' => [['assetId' => self::JPEG, 'extension' => 'JPG']]];
		return [
			'no files' => [['picture' => array_replace($picture, ['files' => []])], Reason::NotAList],
			'a hidden name' => [['picture' => array_replace($picture, ['name' => '.n'])], Reason::BadPath],
			'a slash in the name' => [['picture' => array_replace($picture, ['name' => 'a/b'])], Reason::BadPath],
			'a folder that climbs out' => [['picture' => array_replace($picture, ['folder' => '../x'])], Reason::BadPath],
			'an extension with a dot' => [['picture' => array_replace($picture, ['files' => [['assetId' => self::JPEG, 'extension' => 'J.PG']]])], Reason::BadValue],
			'two members of one extension' => [['picture' => array_replace($picture, ['files' => [['assetId' => self::JPEG, 'extension' => 'JPG'], ['assetId' => self::RAW, 'extension' => 'jpg']]])], Reason::Duplicate],
			'no asset id' => [['picture' => array_replace($picture, ['files' => [['extension' => 'JPG']]])], Reason::BadValue],
			'a sidecar that is no XMP' => [['picture' => array_replace($picture, ['sidecar' => 'JPG.xmp']), 'sidecar' => base64_encode('not xmp')], Reason::NotXmp],
			'sidecar bytes without its name' => [['sidecar' => base64_encode(self::SIDECAR)], Reason::NotXmp],
			'an unknown conflict choice' => [['conflict' => 'replace'], Reason::BadValue],
		];
	}

	/** @param array<string, mixed> $change */
	#[DataProvider('malformed')]
	// spec: IMMICH-008.25
	public function testAMalformedRequestIsRefusedBeforeAnythingIsWritten(array $change, Reason $reason): void {
		$request = [...['target' => '/Photos', 'picture' => ['folder' => 'a', 'name' => 'n', 'files' => [['assetId' => self::JPEG, 'extension' => 'JPG']]], 'sidecar' => null, 'conflict' => 'suffix'], ...$change];

		try {
			$this->copier()->copyPicture($this->alice(), $this->connection(), $request);
			$this->fail('The malformed request was taken');
		} catch (InvalidRequestException $refused) {
			$this->assertSame($reason, $refused->reason);
		}
		$this->assertSame([], $this->filePaths());
	}

	// spec: DELETE-001.22
	public function testAPartWaitsForTheNextSecondWhenItsNameWasJustTrashed(): void {
		$part = '.20260731-101500_Trip_1234.JPG.honeycomb-part';
		$this->putFile(self::FOLDER . "/$part", 'half of an earlier');
		$this->trashedElsewhere($part);

		$this->copyPicture([[self::JPEG, 'JPG']]);

		$this->assertSame([self::FOLDER . "/$part"], $this->trashBin);
		$this->assertSame([101], $this->spacingClock()->pauses);
	}

	// spec: IMMICH-008.27
	public function testTwoCopiesOfOneNameAtOnceEachKeepTheirOwnBytes(): void {
		$this->asset(self::STILL, 'DSCF1234.RAF', 'BBB bytes of the shot');
		$this->asset(self::MOTION, 'DSCF1234.JPG', 'BBBB bytes of the shot');
		$other = new \Fiber(fn (): array => $this->copyPicture([[self::STILL, 'RAF'], [self::MOTION, 'JPG']]));
		$this->immichRoute('GET /assets/' . self::MOTION . '/original', static function (): array {
			/** @psalm-suppress UnusedMethodCall the pause is its effect */
			\Fiber::suspend();
			return [200, self::stream('BBBB bytes of the shot'), 'application/octet-stream'];
		});
		$this->immichRoute('GET /assets/' . self::JPEG . '/original', static function () use ($other): array {
			$other->start();
			return [200, self::stream('jpeg bytes of the shot'), 'application/octet-stream'];
		});

		$first = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		$other->resume();

		$this->assertSame(['verified', null], [$first['status'], $first['suffix']]);
		$second = $other->getReturn();
		$this->assertIsArray($second);
		$this->assertSame(['verified', 2], [$second['status'], $second['suffix']]);
		$this->assertSame(['raw bytes of the shot', 'jpeg bytes of the shot'], [$this->bytes[self::NAME . '.RAF'], $this->bytes[self::NAME . '.JPG']]);
		$this->assertSame(['BBB bytes of the shot', 'BBBB bytes of the shot'], [$this->bytes[self::NAME . '-2.RAF'], $this->bytes[self::NAME . '-2.JPG']]);
		$this->assertSame([], $this->trashBin, 'neither copy took the other\'s part for a leftover');
	}

	// spec: IMMICH-008.16
	public function testANameTakenBetweenTheRenamesFailsThePictureAndKeepsTheOtherFile(): void {
		$this->beforeRename[self::NAME . '.RAF'] = function (): void {
			$this->putFile(self::NAME . '.JPG', 'uploaded meanwhile');
		};

		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$this->assertSame('name', $answer['reason'] ?? null);
		$this->assertSame([], $this->lost);
		$this->assertSame([self::NAME . '.JPG'], $this->filePaths());
		$this->assertSame('uploaded meanwhile', $this->bytes[self::NAME . '.JPG']);
	}

	// spec: IMMICH-008.15
	public function testOnlyPartsOfTheNameThatNoRunningCopyHoldsAreLeftovers(): void {
		$part = self::FOLDER . '/.20260731-101500_Trip_1234';
		$other = self::FOLDER . '/.20260731-101500_Trip_12345.JPG.killed01.honeycomb-part';
		foreach (["$part.JPG.killed01.honeycomb-part", "$part.JPG.running1.honeycomb-part", $other, "$part.JPG.notes"] as $path) {
			$this->putFile($path, 'bytes');
		}
		$folder = $this->copyNode(self::FOLDER);
		$this->assertInstanceOf(Folder::class, $folder);
		$this->copyNames()->hold($folder, '.20260731-101500_Trip_1234.JPG.running1.honeycomb-part');

		$this->assertSame('verified', $this->copyPicture([[self::JPEG, 'JPG']])['status']);

		$this->assertSame(["$part.JPG.killed01.honeycomb-part"], $this->trashBin);
		$this->assertCount(1, $this->copyLocks->held ?? [], 'the copy let its own names go');
	}

	// spec: IMMICH-008.27
	public function testAPartThatIsGoneFailsThePictureAndRecordsNoCopy(): void {
		$this->beforeRename[self::NAME . '.JPG'] = function (): void {
			unset($this->bytes[self::FOLDER . '/.20260731-101500_Trip_1234.JPG.token001.honeycomb-part']);
		};

		try {
			$this->copyPicture([[self::JPEG, 'JPG']]);
			$this->fail('A copy without its part was not refused');
		} catch (NotFoundException) {
			$this->assertSame([], $this->filePaths());
		}

		$this->assertSame([], $this->copyRecords->rows);
		$this->assertSame([], $this->copyLocks?->held);
	}

	// spec: IMMICH-008.12
	#[DataProvider('longStems')]
	public function testALongNamedPairWithItsSidecarIsCopiedWhole(string $stem): void {
		$answer = $this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']], sidecar: self::SIDECAR, name: $stem);

		$this->assertSame('verified', $answer['status']);
		$this->assertSame(["$stem.RAF", "$stem.JPG", "$stem.RAF.xmp"], $answer['files']);
		$this->assertSame('jpeg bytes of the shot', $this->bytes[self::FOLDER . "/$stem.JPG"]);
		$this->assertSame(self::SIDECAR, $this->bytes[self::FOLDER . "/$stem.RAF.xmp"]);
		$this->assertCount(3, $this->filePaths());
		$this->assertSame([], $this->copyLocks?->held);
	}

	/** @return array<string, array{string}> the stems from where a plain cut makes two parts share a name, up to 255 bytes with `.RAF.xmp` */
	public static function longStems(): array {
		return ['RAW and sidecar meet' => [str_repeat('a', 221)], 'RAW and JPEG meet' => [str_repeat('a', 224)], 'the longest' => [str_repeat('a', 247)], 'of two-byte characters' => [str_repeat('ä', 123)]];
	}

	// spec: IMMICH-008.15
	#[DataProvider('partsOfALongName')]
	public function testAPartOfALongNameLeftBehindGoesToTheTrashBin(string $part): void {
		$this->putFile(self::FOLDER . '/' . $part, 'half of an earlier');

		$this->assertSame('verified', $this->copyPicture([[self::JPEG, 'JPG']], name: str_repeat('a', 230))['status']);

		$this->assertSame([self::FOLDER . '/' . $part], $this->trashBin);
	}

	/** @return array<string, array{string}> */
	public static function partsOfALongName(): array {
		$name = str_repeat('a', 230) . '.JPG';
		return ['of this version' => [PartFiles::partName($name, 'killed01')], 'of an older version, uncut' => [".$name.honeycomb-part"]];
	}

	public function testThePartNameOfALongNameKeepsItsTokenWithinTheLimit(): void {
		$name = str_repeat('ä', 120) . '.JPG';

		// 250 bytes leave 250 - 1 - 1 - 8 - 15 = 225 for the name: 108 whole `ä` of two bytes, `~` and 8 digits of the name's hash.
		$this->assertSame('.' . str_repeat('ä', 108) . '~' . substr(hash('sha256', $name), 0, 8) . '.token001.honeycomb-part', PartFiles::partName($name, 'token001'));
		$this->assertSame('.' . str_repeat('a', 225) . '.token001.honeycomb-part', PartFiles::partName(str_repeat('a', 225), 'token001'), 'a name that fits stays whole');
	}
}
