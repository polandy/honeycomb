<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Folder;

use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Folder\FolderTrash;
use OCA\Honeycomb\Service\Folder\FolderTrashOutcome;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Trash\RestoreResult;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTrashBinItems;
use OCA\Honeycomb\Tests\Service\SharesTrashNameSpacing;
use OCP\App\IAppManager;
use OCP\Config\IUserConfig;
use OCP\Files\NotPermittedException;
use OCP\IAppConfig;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class FolderTrashTest extends TestCase {
	use FolderTreeFixture;
	use SharesTrashNameSpacing;

	private bool $protected = false;
	private string $roots = '["/Photos"]';
	private bool $trashBinApp = true;
	private string $trashBinSize = '-1';
	private FakeTrashBinItems $trashItems;

	#[\Override]
	protected function setUp(): void {
		$this->trashItems = new FakeTrashBinItems();
		$this->addFiles(10, '/Photos/2019/trip/IMG_1.JPG', '/Photos/2019/trip/IMG_1.NEF', '/Photos/2019/trip/IMG_1.JPG.xmp', '/Photos/2019/trip/sub/notes.txt');
	}

	private function service(): FolderTrash {
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturnCallback(fn (string $app, string $key, string $default): string => match (true) {
			$app === 'honeycomb' && $key === OriginalsGuard::KEY => $this->protected ? OriginalsGuard::ON : OriginalsGuard::OFF,
			$app === 'files_trashbin' && $key === 'trashbin_size' => $this->trashBinSize,
			default => $default,
		});
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturnCallback(fn (string $user, string $app, string $key, string $default): string => $key === 'library_roots' ? $this->roots : $default);
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturnCallback(fn (string $app): bool => $app === 'files_trashbin' && $this->trashBinApp);
		$logger = $this->createStub(LoggerInterface::class);
		return new FolderTrash($this->resolver(), new SettingsService($userConfig), new OriginalsGuard($appConfig, $logger), new TrashBinGuard($userConfig, $appConfig), $this->trashSpacing(), $apps, $this->trashItems, $logger);
	}

	private function trip(): int {
		return $this->folderIds['/Photos/2019/trip'];
	}

	/** Asserts the refusal and that the folder and every file in it are still there. */
	private function assertRefused(FolderTrashOutcome $expected, int $folderId): void {
		$answer = $this->service()->trash($this->user(), $folderId);
		$this->assertSame($expected, $answer->outcome);
		$this->assertSame([], $answer->stayed);
		$this->assertSame([], $this->deleted);
		$this->assertSame([], $this->gone);
	}

	// spec: DELETE-007.4, DELETE-007.9
	public function testTrashesTheFolderWithOneDelete(): void {
		$answer = $this->service()->trash($this->user(), $this->trip());

		$this->assertSame(FolderTrashOutcome::Trashed, $answer->outcome);
		$this->assertSame(['/Photos/2019/trip'], $this->deleted);
		$this->assertFalse($this->exists('/Photos/2019/trip'));
		$this->assertFalse($this->exists('/Photos/2019/trip/sub/notes.txt'));
		$this->assertTrue($this->exists('/Photos/2019'));
	}

	// spec: DELETE-007.6
	public function testRefusesWhileTheOriginalsAreProtectedTouchingNothing(): void {
		$this->protected = true;

		try {
			$this->service()->trash($this->user(), $this->trip());
			$this->fail('The protected originals were not refused');
		} catch (OriginalsProtectedException $refused) {
			$this->assertSame('The admin protects the originals', $refused->getMessage());
		}
		$this->assertSame([], $this->deleted);
	}

	// spec: DELETE-007.6
	public function testRefusesAFolderWithoutTheDeletePermission(): void {
		$this->undeletable['/Photos/2019/trip'] = true;

		$this->assertRefused(FolderTrashOutcome::NotPermitted, $this->trip());
	}

	// spec: DELETE-007.6
	public function testRefusesALibraryRoot(): void {
		$this->assertRefused(FolderTrashOutcome::LibraryRoot, $this->folderIds['/Photos']);
	}

	// spec: DELETE-007.6
	public function testRefusesAFolderAboveALibraryRoot(): void {
		$this->roots = '["/Media", "Photos/2019/trip/sub/"]';

		$this->assertRefused(FolderTrashOutcome::LibraryRoot, $this->trip());
	}

	// spec: DELETE-007.6
	public function testRefusesAFolderInAShareTheUserReceived(): void {
		$this->received['/Photos/2019/trip'] = true;

		$this->assertRefused(FolderTrashOutcome::SharedWithYou, $this->trip());
	}

	// spec: DELETE-007.6
	public function testRefusesWhenTheTrashBinAppIsOff(): void {
		$this->trashBinApp = false;

		$this->assertRefused(FolderTrashOutcome::NoTrashBin, $this->trip());
	}

	// spec: DELETE-007.6
	public function testRefusesAStorageTheTrashBinDoesNotWrap(): void {
		$this->storages = [];

		$this->assertRefused(FolderTrashOutcome::NoTrashBin, $this->trip());
	}

	// spec: DELETE-007.6
	public function testRefusesAFolderAsLargeAsTheTrashBinSize(): void {
		$this->trashBinSize = '40';

		$this->assertRefused(FolderTrashOutcome::NoTrashBin, $this->trip());
	}

	// spec: DELETE-007.6
	public function testAnswersNotFoundForAnUnknownIdAFileAndTheUserRoot(): void {
		$this->assertRefused(FolderTrashOutcome::NotFound, 99_999);
		$this->assertRefused(FolderTrashOutcome::NotFound, $this->fileSpecs['/Photos/2019/trip/IMG_1.JPG'][0]);
		$this->assertRefused(FolderTrashOutcome::NotFound, $this->folderIds['']);
	}

	// spec: DELETE-007.6
	public function testALockedFolderAnswersLockedWithNothingMoved(): void {
		$this->deleteFailure = new LockedException('/alice/files/Photos/2019/trip');

		$answer = $this->service()->trash($this->user(), $this->trip());

		$this->assertSame(FolderTrashOutcome::Locked, $answer->outcome);
		$this->assertTrue($this->exists('/Photos/2019/trip/IMG_1.JPG'));
	}

	// spec: DELETE-007.6
	public function testADeleteTheStorageRefusesAnswersNotPermitted(): void {
		$this->deleteFailure = new NotPermittedException('no');

		$this->assertSame(FolderTrashOutcome::NotPermitted, $this->service()->trash($this->user(), $this->trip())->outcome);
	}

	// spec: DELETE-007.7
	public function testAnswersPartialWithTheFilesThatStayed(): void {
		$this->stays['/Photos/2019/trip/IMG_1.NEF'] = true;
		$this->stays['/Photos/2019/trip/sub/notes.txt'] = true;

		$answer = $this->service()->trash($this->user(), $this->trip());

		$this->assertSame(FolderTrashOutcome::Partial, $answer->outcome);
		$this->assertEqualsCanonicalizing(['/Photos/2019/trip/IMG_1.NEF', '/Photos/2019/trip/sub/notes.txt'], $answer->stayed);
		$this->assertCount(2, $answer->stayed);
	}

	// spec: DELETE-007.5
	public function testRestoresTheFolderFromTheTrashBin(): void {
		$this->service()->trash($this->user(), $this->trip());
		$this->trashItems->items['alice'] = [new TrashedFile($this->trip(), '/Photos/2019/trip', 100, new \stdClass())];

		$this->assertSame(RestoreResult::Restored, $this->service()->restore($this->user(), $this->trip()));
		$this->assertSame([$this->trip()], array_map(static fn (TrashedFile $file): int => $file->fileId, $this->trashItems->restored));
	}

	// spec: DELETE-007.5
	public function testRestoreRefusesAFolderNotInTheTrashBinOrWithItsPlaceTaken(): void {
		$this->assertSame(RestoreResult::NotInTrash, $this->service()->restore($this->user(), $this->trip()));
		$this->trashItems->items['alice'] = [new TrashedFile($this->trip(), '/Photos/2019/trip', 100, new \stdClass())];
		$this->assertSame(RestoreResult::Conflict, $this->service()->restore($this->user(), $this->trip()));
		$this->assertSame([], $this->trashItems->restored);
	}

	// spec: DELETE-007.5
	public function testRestoreRefusesWhileTheOriginalsAreProtected(): void {
		$this->protected = true;

		$this->expectException(OriginalsProtectedException::class);
		$this->service()->restore($this->user(), $this->trip());
	}

	// spec: DELETE-001.22
	public function testTwoFoldersOfOneNameAreTrashedInDifferentSeconds(): void {
		$this->addFiles(10, '/Photos/2020/trip/IMG_2.JPG');

		$first = $this->service()->trash($this->user(), $this->trip());
		$second = $this->service()->trash($this->user(), $this->folderIds['/Photos/2020/trip']);

		$this->assertSame([FolderTrashOutcome::Trashed, FolderTrashOutcome::Trashed], [$first->outcome, $second->outcome]);
		$this->assertSame(['/Photos/2019/trip', '/Photos/2020/trip'], $this->deleted);
		$this->assertSame([101], $this->spacingClock()->pauses);
	}

	// spec: DELETE-001.25
	public function testAFolderAnswersLockedWhileAnotherRequestDeletesForTheWholeWait(): void {
		$this->spacingLocks = new FakeLocks([TrashNameSpacing::lockKey('alice')]);

		$this->assertRefused(FolderTrashOutcome::Locked, $this->trip());
	}
}
