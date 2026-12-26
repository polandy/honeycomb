<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\FolderNotEmptyException;
use OCA\Honeycomb\SelectionFolders\FolderNotTrashedException;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\FolderTrashService;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\IAppConfig;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

/** *Remove empty folder…*: the server checks right before that the folder is the user's, was scanned and holds nothing (SELFOLDERS-006). */
final class FolderTrashServiceTest extends TestCase {
	private const int EMPTY = 100;
	private const int WITH_HIDDEN_FILE = 200;
	private const int WITH_COPY = 400;

	private FakeScanStore $store;
	private FakeFolderTrasher $folders;
	private string $protect = 'no';

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeScanStore();
		$this->folders = new FakeFolderTrasher();
		$this->store->startScan('anna', 'scan1', [self::EMPTY => '/Auswahl/a', self::WITH_HIDDEN_FILE => '/Auswahl/b', self::WITH_COPY => '/Auswahl/d'], 10);
		$this->store->setPass('anna', 'scan1', FolderRow::DONE, 20, 20);
		$this->store->saveFiles('anna', [FileRow::listed(9, FileRow::COPY, 9, self::WITH_COPY, '/Auswahl/d/x.jpg', 1, 'e', FileRow::RENDERED)]);
		$this->folders->empty = [self::EMPTY => true, self::WITH_HIDDEN_FILE => false, self::WITH_COPY => true];
	}

	private function service(): FolderTrashService {
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (): string => $this->protect);
		return new FolderTrashService($this->store, $this->folders, new OriginalsGuard($config, new NullLogger()));
	}

	private function anna(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('anna');
		return $user;
	}

	// spec: SELFOLDERS-006.8
	public function testAnEmptyScannedFolderGoesToTheTrashBinAndLeavesTheList(): void {
		$this->service()->trash($this->anna(), self::EMPTY);

		$this->assertSame([self::EMPTY], $this->folders->trashed);
		$this->assertSame([self::WITH_HIDDEN_FILE, self::WITH_COPY], array_map(static fn (FolderRow $row): int => $row->folderId, $this->store->folders('anna')));
	}

	// spec: SELFOLDERS-006.7, SELFOLDERS-006.8
	public function testAFolderHoldingAnythingIsNotEmptyAndNothingIsTouched(): void {
		$refused = [];
		foreach ([self::WITH_HIDDEN_FILE, self::WITH_COPY] as $folderId) {
			try {
				$this->service()->trash($this->anna(), $folderId);
			} catch (FolderNotEmptyException) {
				$refused[] = $folderId;
			}
		}

		$this->assertSame([self::WITH_HIDDEN_FILE, self::WITH_COPY], $refused);
		$this->assertSame([], $this->folders->trashed);
		$this->assertCount(3, $this->store->folders('anna'));
	}

	// spec: SELFOLDERS-006.8
	public function testAFolderThatIsNoSelectionFolderOfTheUserOrIsGoneIsNotFound(): void {
		$this->store->startScan('bert', 'scan9', [500 => '/x'], 10);
		$this->store->setPass('bert', 'scan9', FolderRow::DONE, 20, 20);
		$this->folders->empty[500] = true;
		unset($this->folders->empty[self::EMPTY]);

		$refused = [];
		foreach ([500, 999, self::EMPTY] as $folderId) {
			try {
				$this->service()->trash($this->anna(), $folderId);
			} catch (FolderNotFoundException) {
				$refused[] = $folderId;
			}
		}

		$this->assertSame([500, 999, self::EMPTY], $refused);
		$this->assertSame([], $this->folders->trashed);
	}

	// spec: SELFOLDERS-006.8
	public function testAFolderTheScanHasNotFinishedIsNotRemoved(): void {
		$this->store->setPass('anna', 'scan1', 'copies', null, 20);

		$this->expectException(FolderNotFoundException::class);
		$this->service()->trash($this->anna(), self::EMPTY);
	}

	// spec: SELFOLDERS-006.9
	public function testProtectedOriginalsRefuseBeforeAnythingIsRead(): void {
		$this->protect = 'yes';

		try {
			$this->service()->trash($this->anna(), self::EMPTY);
			$this->fail('The protected originals must refuse.');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->folders->trashed);
			$this->assertCount(3, $this->store->folders('anna'));
		}
	}

	// spec: SELFOLDERS-006.8
	public function testATrashBinThatWouldNotKeepTheFolderLeavesItInTheList(): void {
		$this->folders->result = TrashResult::NoTrashBin;

		try {
			$this->service()->trash($this->anna(), self::EMPTY);
			$this->fail('A folder the trash bin would not keep must stay.');
		} catch (TrashBinDisabledException) {
			$this->assertCount(3, $this->store->folders('anna'));
		}
	}

	// spec: SELFOLDERS-006.8
	public function testAFailedMoveNamesTheResultAndLeavesTheFolderInTheList(): void {
		$this->folders->result = TrashResult::Locked;

		try {
			$this->service()->trash($this->anna(), self::EMPTY);
			$this->fail('A failed move must be reported.');
		} catch (FolderNotTrashedException $failure) {
			$this->assertSame(TrashResult::Locked, $failure->result);
			$this->assertCount(3, $this->store->folders('anna'));
		}
	}

	// spec: SELFOLDERS-006.7
	public function testOnlyScannedFoldersWithNoCopyLeftAndNothingInThemAreListedEmpty(): void {
		$this->assertSame([self::EMPTY], $this->service()->empty($this->anna()));
	}

	// spec: SELFOLDERS-006.7
	public function testNoScanListsNoEmptyFolder(): void {
		$this->store->forgetUser('anna');

		$this->assertSame([], $this->service()->empty($this->anna()));
	}
}
