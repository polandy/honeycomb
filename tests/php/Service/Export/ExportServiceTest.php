<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Export;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Export\InvalidExportNameException;
use OCA\Honeycomb\Service\Export\NameOfRawException;
use OCA\Honeycomb\Service\Export\NoSpaceForExportException;
use OCA\Honeycomb\Service\Export\NotAJpegException;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\Constants;
use OCP\Files\GenericFileException;
use OCP\Files\NotEnoughSpaceException;
use OCP\Files\NotPermittedException;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ExportServiceTest extends TestCase {
	use ExportFixture;

	private const string LOCK = 'honeycomb/export/' . self::FOLDER_ID;

	/** @return array{fileId: int, etag: string, path: string, name: string} */
	private function store(string $name = 'IMG.jpg', string $bytes = self::JPEG, string $folder = self::FOLDER): array {
		return $this->service()->store($this->user(), $folder, $name, $this->uploaded($bytes))->toArray();
	}

	/**
	 * Stores and expects the failure, with nothing new, changed or locked behind it.
	 * @param class-string<\Throwable> $failure
	 */
	private function assertRefused(string $failure, string $name = 'IMG.jpg', string $bytes = self::JPEG, string $folder = self::FOLDER): void {
		$before = $this->stored;
		try {
			$this->store($name, $bytes, $folder);
		} catch (\Throwable $thrown) {
			$this->assertInstanceOf($failure, $thrown);
			$this->assertSame($before, $this->stored);
			$this->assertSame([], $this->forbidden);
			$this->assertSame([], $this->locks()->held);
			$this->assertNotContains('export', array_column($this->recorder()->lines(), 'action'));
			return;
		}
		$this->fail("The export did not fail with $failure.");
	}

	// spec: EDIT-008.11
	public function testStoresTheBytesAsANewFileAndAnswersIt(): void {
		$this->put('other.jpg');

		$answer = $this->store();

		$id = $this->created[0];
		$this->assertSame(['fileId' => $id, 'etag' => "etag-$id-2", 'path' => '/Photos/IMG.jpg', 'name' => 'IMG.jpg'], $answer);
		$this->assertSame(['other.jpg' => 'theirs', 'IMG.jpg' => self::JPEG], $this->contents());
		$this->assertSame([], $this->forbidden);
	}

	// spec: EDIT-008.5, EDIT-008.7
	public function testATakenNameGetsTheNextCounterAndTheFileThereKeepsItsBytesAndItsEtag(): void {
		$this->put('IMG.JPG');
		$this->put('img-2.jpg');
		$before = $this->stored;

		$answer = $this->store('img.jpg');

		$this->assertSame(['img-3.jpg', '/Photos/img-3.jpg'], [$answer['name'], $answer['path']]);
		$this->assertSame($before, array_intersect_key($this->stored, $before));
		$this->assertSame(self::JPEG, $this->contents()['img-3.jpg']);
		$this->assertSame([], $this->forbidden);
	}

	/** @return array<string, array{string, string}> */
	public static function namesOfRaws(): array {
		return ['the original' => ['IMG_1.NEF', 'IMG_1.jpg'], 'another letter case' => ['IMG_1.nef', 'img_1.jpg'], 'an umlaut' => ['ÄHRE.CR3', 'ähre.jpg'], 'digits' => ['100.ARW', '100.jpg']];
	}

	// spec: EDIT-008.18
	#[DataProvider('namesOfRaws')]
	public function testANameThatWouldPairWithARawIsRefusedAndNothingIsWritten(string $raw, string $name): void {
		$this->put('other.NEF');
		$this->put($raw);

		$this->assertRefused(NameOfRawException::class, $name);
		$this->assertSame([], $this->created);
	}

	// spec: EDIT-008.18
	public function testARawThatPairsByTheUsersSettingsIsFoundInTheOtherSubfolder(): void {
		$this->settings = '{"rawExtensions":["x3f"],"renderedExtensions":["jpg"],"folderMode":{"kind":"separate-subfolders","rawSubfolder":"RAW","renderedSubfolder":"Photos"}}';
		$root = $this->treeOf([$this->file(3, '/RAW/IMG.X3F'), $this->file(4, '/RAW/IMG_2.NEF')], '/');

		$answer = $this->service(['/' => $root])->store($this->user(), self::FOLDER, 'IMG_2.jpg', $this->uploaded());
		$this->assertSame('IMG_2.jpg', $answer->name);

		$this->expectException(NameOfRawException::class);
		$this->service(['/' => $root])->store($this->user(), self::FOLDER, 'IMG.jpg', $this->uploaded());
	}

	// spec: EDIT-008.5, EDIT-008.18
	public function testATakenNameCountsPastTheNameOfARaw(): void {
		$this->put('IMG.jpg');
		$this->put('IMG.NEF');
		$this->put('img-2.nef');

		$this->assertSame('IMG-3.jpg', $this->store()['name']);
	}

	// spec: EDIT-008.18
	public function testARawOfAnotherNameLeavesTheNameAsItWas(): void {
		$this->put('IMG_1.NEF');

		$this->assertSame('IMG_1-edited.jpg', $this->store('IMG_1-edited.jpg')['name']);
	}

	// spec: EDIT-008.7
	public function testTwoStoresOfOneNameGiveTwoFiles(): void {
		$first = $this->store('IMG.jpg', self::JPEG . 'one');
		$second = $this->store('IMG.jpg', self::JPEG . 'two');

		$this->assertNotSame($first['fileId'], $second['fileId']);
		$this->assertSame(['IMG.jpg' => self::JPEG . 'one', 'IMG-2.jpg' => self::JPEG . 'two'], $this->contents());
	}

	// spec: EDIT-008.7
	public function testAFileThatAppearsBetweenTheCheckAndTheCreateKeepsItsBytes(): void {
		$this->beforeCreate = function (string $name): void {
			if ($name === 'IMG.jpg') {
				$this->put('IMG.jpg', 'just arrived');
			}
		};

		$answer = $this->store();

		$this->assertSame('IMG-2.jpg', $answer['name']);
		$this->assertSame(['IMG.jpg' => 'just arrived', 'IMG-2.jpg' => self::JPEG], $this->contents());
		$this->assertSame([], $this->forbidden);
	}

	// spec: EDIT-008.7
	public function testAHundredNamesThatAppearEndInAStorageErrorAndNotInALoop(): void {
		$asked = [];
		$this->beforeCreate = function (string $name) use (&$asked): void {
			$asked[] = $name;
			$this->put($name);
		};

		try {
			$this->store();
			$this->fail('The export found a name though all were taken.');
		} catch (GenericFileException) {
			$this->assertCount(100, $asked);
			$this->assertSame('IMG-100.jpg', end($asked));
			$this->assertSame(array_fill_keys($asked, 'theirs'), $this->contents());
			$this->assertSame([], $this->forbidden);
			$this->assertSame([], $this->locks()->held);
		}
	}

	// spec: EDIT-008.7
	public function testWaitsForTheFolderWhileAnotherExportWritesIntoItAndGivesUp(): void {
		$locks = $this->locks = new FakeLocks([self::LOCK]);

		try {
			$this->store();
			$this->fail('The export wrote beside another one.');
		} catch (LockedException) {
			$this->assertSame([], $this->stored);
			$this->assertSame([self::LOCK => true], $locks->held);
		}
	}

	public function testReleasesTheFolderAfterwards(): void {
		$this->store();

		$this->assertSame([], $this->locks()->held);
	}

	/** @return array<string, array{string, class-string<\Throwable>}> */
	public static function badFolders(): array {
		return [
			'missing' => ['/Gone', FolderNotFoundException::class],
			'above the user\'s files' => ['/Photos/../../bob', InvalidRequestException::class],
			'a doubled slash' => ['//etc', InvalidRequestException::class],
			'a null byte' => ["/Photos\0", InvalidRequestException::class],
			'another user\'s files' => ['/bob/files/Photos', FolderNotFoundException::class],
			'a file' => ['/Photos.txt', FolderNotFoundException::class],
			'a folder outside the user\'s files' => ['/Linked', FolderNotFoundException::class],
			'not readable' => ['/Private', FolderNotReadableException::class],
		];
	}

	/**
	 * @param class-string<\Throwable> $failure
	 */
	// spec: EDIT-008.14
	#[DataProvider('badFolders')]
	public function testAFolderThatIsNoTargetIsRefused(string $path, string $failure): void {
		$outside = $this->createStub(\OCP\Files\Folder::class);
		$outside->method('getPath')->willReturn('/bob/files/Linked');
		$service = $this->service(['/Photos.txt' => $this->file(3, '/Photos.txt'), '/Linked' => $outside, '/Private' => $this->folder('/Private', false)]);

		try {
			$service->store($this->user(), $path, 'IMG.jpg', $this->uploaded());
			$this->fail('The folder was taken.');
		} catch (\Throwable $thrown) {
			$this->assertInstanceOf($failure, $thrown);
			$this->assertSame([], $this->stored);
			if ($thrown instanceof InvalidRequestException) {
				$this->assertSame(Reason::BadPath, $thrown->reason);
			}
		}
	}

	// spec: EDIT-008.14
	public function testAReadOnlyFolderIsRefused(): void {
		$this->creatable = false;

		$this->assertRefused(FolderNotWritableException::class);
	}

	/** @return array<string, array{int}> */
	public static function sharesWithoutAPermission(): array {
		return [
			'create' => [Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE],
			'update, which the bytes need' => [Constants::PERMISSION_READ | Constants::PERMISSION_CREATE],
		];
	}

	// spec: EDIT-008.14
	#[DataProvider('sharesWithoutAPermission')]
	public function testASharedFolderWithoutThePermissionIsRefused(int $permissions): void {
		$this->storagePermissions = $permissions;

		$this->assertRefused(FolderNotWritableException::class);
	}

	// spec: EDIT-008.14
	public function testAStorageThatRefusesTheNewFileIsNotWritable(): void {
		$this->createFailure = new NotPermittedException('no');

		$this->assertRefused(FolderNotWritableException::class);
	}

	// spec: EDIT-008.14
	public function testABadNameIsRefused(): void {
		$this->assertRefused(InvalidExportNameException::class, 'a/b.jpg');
	}

	// spec: EDIT-008.14
	public function testANameTheServerForbidsIsRefused(): void {
		$this->refusedName = 'CON.jpg';

		$this->assertRefused(InvalidExportNameException::class, 'CON.jpg');
	}

	/** @return array<string, array{string}> */
	public static function noJpegs(): array {
		return ['empty' => [''], 'two bytes' => ["\xFF\xD8"], 'a PNG' => ["\x89PNG\r\n\x1A\n"], 'a wrong third byte' => ["\xFF\xD8\x00\xFF"], 'a JPEG further in' => [" \xFF\xD8\xFF"]];
	}

	// spec: EDIT-008.14
	#[DataProvider('noJpegs')]
	public function testABodyThatIsNoJpegIsRefused(string $bytes): void {
		$this->assertRefused(NotAJpegException::class, bytes: $bytes);
	}

	// spec: EDIT-008.14
	public function testAnUploadThatIsGoneIsAStorageError(): void {
		$this->expectException(GenericFileException::class);

		$this->service()->store($this->user(), self::FOLDER, 'IMG.jpg', sys_get_temp_dir() . '/honeycomb-no-such-upload');
	}

	// spec: EDIT-008.14
	public function testAFullQuotaIsRefusedBeforeAnythingIsCreated(): void {
		$this->free = strlen(self::JPEG) - 1;

		$this->assertRefused(NoSpaceForExportException::class);
		$this->assertSame([], $this->created);
	}

	// spec: EDIT-008.14
	public function testNoFreeSpaceAtAllIsAFullQuotaAndNotAnUnknownOne(): void {
		$this->free = 0;

		$this->assertRefused(NoSpaceForExportException::class);
	}

	/** @return array<string, array{int|float}> */
	public static function enoughSpace(): array {
		return ['exactly enough' => [strlen(self::JPEG)], 'unknown' => [-2], 'unlimited' => [-3], 'not computed' => [-1]];
	}

	// spec: EDIT-008.14
	#[DataProvider('enoughSpace')]
	public function testEnoughOrUnknownSpaceStoresTheCopy(int|float $free): void {
		$this->free = $free;

		$this->assertSame('IMG.jpg', $this->store()['name']);
	}

	/** @return array<string, array{\Throwable, class-string<\Throwable>}> */
	public static function writeFailures(): array {
		return [
			'the storage fails' => [new GenericFileException('disk'), GenericFileException::class],
			'the quota fills up' => [new NotEnoughSpaceException(), NoSpaceForExportException::class],
			'something unexpected' => [new \RuntimeException('?'), \RuntimeException::class],
		];
	}

	/**
	 * @param class-string<\Throwable> $failure
	 */
	// spec: EDIT-008.12
	#[DataProvider('writeFailures')]
	public function testAWriteThatFailsInTheMiddleLeavesNoFile(\Throwable $thrown, string $failure): void {
		$this->put('other.jpg');
		$this->onWrite = function (string $name) use ($thrown): never {
			$this->write($name, 'half');
			throw $thrown;
		};

		$this->assertRefused($failure);

		$this->assertSame($this->created, $this->deleted);
		$this->assertSame([['action' => 'trash', 'user' => 'alice', 'fileId' => $this->created[0], 'result' => 'trashed']], $this->recorder()->lines());
	}

	// spec: EDIT-008.12
	public function testAWriteThatStoresOnlyAPartLeavesNoFile(): void {
		$this->onWrite = function (string $name, string $bytes): void {
			$this->write($name, substr($bytes, 0, 5));
		};

		$this->assertRefused(GenericFileException::class);
		$this->assertCount(1, $this->deleted);
	}

	// spec: EDIT-008.7, EDIT-008.12
	public function testTheCleanUpLeavesAFileOfSomebodyElseThatTookTheName(): void {
		$this->onWrite = function (string $name): never {
			$this->put($name, 'theirs now');
			throw new GenericFileException('disk');
		};

		try {
			$this->store();
			$this->fail('The export did not fail.');
		} catch (GenericFileException $failure) {
			$this->assertSame('disk', $failure->getMessage());
			$this->assertSame(['IMG.jpg' => 'theirs now'], $this->contents());
			$this->assertSame([[], []], [$this->deleted, $this->forbidden]);
		}
	}

	// spec: EDIT-008.12
	public function testACleanUpFindsNothingToDoWhenTheFileIsGoneAlready(): void {
		$this->onWrite = function (): never {
			$this->stored = [];
			throw new GenericFileException('disk');
		};

		$this->assertRefused(GenericFileException::class);
		$this->assertSame([[], []], [$this->deleted, $this->recorder()->lines()]);
	}

	public function testACleanUpThatFailsIsLoggedAndTheFirstFailureIsTheAnswer(): void {
		$this->deleteFailure = new NotPermittedException('/alice/files/Photos/IMG.jpg');
		$this->onWrite = static fn (): never => throw new GenericFileException('disk');

		try {
			$this->store();
			$this->fail('The export did not fail.');
		} catch (GenericFileException $failure) {
			$this->assertSame('disk', $failure->getMessage());
		}
		$id = $this->created[0];
		$this->assertSame([['action' => 'trash', 'user' => 'alice', 'fileId' => $id, 'result' => 'failed']], $this->recorder()->lines());
		$warnings = array_values(array_filter($this->recorder()->records, static fn (array $record): bool => $record['level'] === 'warning'));
		$this->assertSame([['fileId' => $id, 'reason' => NotPermittedException::class]], array_column($warnings, 'context'));
		$this->assertSame([], $this->locks()->held);
	}

	// spec: EDIT-008.11
	public function testTheAuditLineHoldsTheFileIdAndNoPath(): void {
		$answer = $this->store();

		$this->assertSame([['action' => 'export', 'user' => 'alice', 'fileId' => $answer['fileId'], 'result' => 'exported', 'targetFolderId' => self::FOLDER_ID]], $this->recorder()->lines());
		$this->assertStringNotContainsString('Photos', json_encode($this->recorder()->records, JSON_THROW_ON_ERROR));
	}

	// spec: EDIT-008.11
	public function testTheUsersOwnFolderIsATargetToo(): void {
		$root = $this->photos();
		$root->method('getRelativePath')->willReturn('/');
		$answer = $this->service(['/' => $root])->store($this->user(), '/', 'IMG.jpg', $this->uploaded());

		$this->assertSame('/IMG.jpg', $answer->path);
	}

	// spec: DELETE-001.22
	public function testTheCleanUpWaitsForTheNextSecondWhenTheNameWasJustTrashed(): void {
		$this->onWrite = static fn (): never => throw new GenericFileException('disk');
		$this->trashedElsewhere('IMG.jpg');

		$this->assertRefused(GenericFileException::class);

		$this->assertSame($this->created, $this->deleted);
		$this->assertSame([101], $this->spacingClock()->pauses);
	}
}
