<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\DuplicateCleanupsController;
use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Folder\CleanupRuns;
use OCA\Honeycomb\Service\Folder\FolderTrash;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Trash\CleanupRestore;
use OCA\Honeycomb\Service\Trash\CleanupTrash;
use OCA\Honeycomb\Service\Trash\RestoreService;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Tests\Service\FakeCleanupLogStore;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeTrashBinItems;
use OCA\Honeycomb\Tests\Service\Folder\FolderTreeFixture;
use OCA\Honeycomb\Tests\Service\ReadsFolderContents;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCA\Honeycomb\Tests\Service\StatsFixture;
use OCP\App\IAppManager;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Files\NotPermittedException;
use OCP\IAppConfig;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class DuplicateCleanupsControllerTest extends TestCase {
	use FolderTreeFixture;
	use ReadsFolderContents;
	use SpacesTrashNames;
	use StatsFixture;

	private const string RUN = 'abcdefgh12345678';
	private const int NOW = 10_000_000;

	private bool $protected = false;
	private FakeTrashBinItems $trashItems;
	private FakeCleanupLogStore $log;

	#[\Override]
	protected function setUp(): void {
		$this->trashItems = new FakeTrashBinItems();
		$this->log = new FakeCleanupLogStore();
		// The run moved copy 501 (with its sidecar 502) and 504 out of Backup, and 503 out of Other, which still holds a hidden file.
		$this->addFolders('/Photos/2020/Trip/Backup');
		$this->addFiles(10, '/Photos/2020/Trip/IMG_4.JPG', '/Photos/2020/Other/.nomedia');
		$backup = $this->folderIds['/Photos/2020/Trip/Backup'];
		$other = $this->folderIds['/Photos/2020/Other'];
		$this->log->record('alice', [
			new CleanupEntry(self::RUN, 501, 501, $backup, 'Photos/2020/Trip/Backup', 300, self::NOW - 60),
			new CleanupEntry(self::RUN, 501, 502, $backup, 'Photos/2020/Trip/Backup', 5, self::NOW - 60),
			new CleanupEntry(self::RUN, 503, 503, $other, 'Photos/2020/Other', 200, self::NOW - 60),
			new CleanupEntry(self::RUN, 504, 504, $backup, 'Photos/2020/Trip/Backup', 400, self::NOW - 50),
		]);
		$this->log->record('bob', [new CleanupEntry('bobsbobsbobsbobs', 9, 9, $backup, 'x', 1, self::NOW)]);
		$this->trashItems->items['alice'] = [
			new TrashedFile(501, '/Photos/2020/Trip/Backup/IMG_1.JPG', 100, new \stdClass()),
			new TrashedFile(502, '/Photos/2020/Trip/Backup/IMG_1.JPG.xmp', 100, new \stdClass()),
			// 503 expired from the trash bin; 504's place is taken by a file of the same name.
			new TrashedFile(504, '/Photos/2020/Trip/IMG_4.JPG', 100, new \stdClass()),
		];
	}

	private function controller(): DuplicateCleanupsController {
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturnCallback(fn (string $app, string $key, string $default): string => $key === OriginalsGuard::KEY ? ($this->protected ? OriginalsGuard::ON : OriginalsGuard::OFF) : $default);
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturnCallback(static fn (string $user, string $app, string $key, string $default): string => $key === 'library_roots' ? '["/Photos/2020", "/Photos/Root"]' : $default);
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn(true);
		$logger = $this->createStub(LoggerInterface::class);
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->user());
		$request = $this->createStub(IRequest::class);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		$guard = new OriginalsGuard($appConfig, $logger);
		$settings = new SettingsService($userConfig);
		$runs = new CleanupRuns($this->log, $this->resolver(), $settings, $time, $this->folderContents());
		$restore = new CleanupRestore($this->log, new RestoreService($this->trashItems, new UserPhotos($this->resolver()), new FakeFlagStore(), $guard, $time, $logger), $this->stats());
		$folders = new FolderTrash($this->resolver(), $settings, $guard, new TrashBinGuard($userConfig, $appConfig), $this->trashSpacing(), $apps, $this->trashItems, $logger);
		return new DuplicateCleanupsController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $runs, $restore, $folders);
	}

	/**
	 * @return array{int, mixed} the status and the decoded body
	 * @param Response<*, *> $response
	 */
	private static function answer(Response $response): array {
		return [$response->getStatus(), json_decode($response->render(), true, flags: JSON_THROW_ON_ERROR)];
	}

	/** @return list<array<string, mixed>> the runs the index answers */
	private function runs(): array {
		/** @var mixed $body */
		$body = json_decode($this->controller()->index()->render(), true, flags: JSON_THROW_ON_ERROR);
		/** @var list<array<string, mixed>> */
		return is_array($body) && is_array($body['runs'] ?? null) ? $body['runs'] : [];
	}

	// spec: DUPLICATES-006.18
	public function testTheRecentRunsCountCopiesFilesBytesAndFoldersOfTheUserOnly(): void {
		$this->log->record('alice', [new CleanupEntry('oldoldoldoldoldo', 7, 7, 1, 'Photos', 1, self::NOW - CleanupTrash::RETENTION_SECONDS - 1)]);

		[$status, $body] = self::answer($this->controller()->index());

		$this->assertSame(200, $status);
		$this->assertSame(['runs' => [[
			'run' => self::RUN, 'at' => self::NOW - 50, 'copies' => 3, 'files' => 4, 'bytes' => 905,
			'folders' => [
				['folderId' => $this->folderIds['/Photos/2020/Trip/Backup'], 'path' => 'Photos/2020/Trip/Backup', 'copies' => 2],
				['folderId' => $this->folderIds['/Photos/2020/Other'], 'path' => 'Photos/2020/Other', 'copies' => 1],
			],
			'left' => 3, 'restored' => 0, 'gone' => 0,
		]]], $body);
	}

	// spec: DUPLICATES-006.19
	public function testARestoreThatPartlyFailsMarksEachCopyAndKeepsTheFailedOneForLater(): void {
		$this->assertSame([200, ['restored' => 1, 'gone' => 1, 'failed' => 1]], self::answer($this->controller()->restore(self::RUN)));

		$this->assertSame([501, 502], array_map(static fn (TrashedFile $file): int => $file->fileId, $this->trashItems->restored));
		$this->assertSame(
			[501 => CleanupState::Restored, 502 => CleanupState::Restored, 503 => CleanupState::Gone, 504 => CleanupState::Trashed],
			array_combine(array_map(static fn (CleanupEntry $entry): int => $entry->fileId, $this->log->run('alice', self::RUN)), array_map(static fn (CleanupEntry $entry): CleanupState => $entry->state, $this->log->run('alice', self::RUN))),
		);
		$this->assertSame(['left' => 1, 'restored' => 1, 'gone' => 1], array_intersect_key($this->runs()[0] ?? [], ['left' => 0, 'restored' => 0, 'gone' => 0]));
	}

	// spec: STATS-001.101
	public function testARestoreOnALaterDayTakesTheCopiesOffTheDayOfTheCleanupAndLeavesOtherDaysAlone(): void {
		$cleanup = ['trash_pictures' => 3, 'trash_files' => 4, 'trash_bytes' => 905, 'duplicates_removed_pictures' => 3, 'duplicates_removed_files' => 4, 'duplicates_removed_bytes' => 905];
		$this->statsStore()->rows['alice']['1970-04-26'] = $cleanup;
		$this->statsStore()->rows['alice']['2026-03-01'] = ['duplicates_removed_pictures' => 9, 'duplicates_removed_files' => 9, 'duplicates_removed_bytes' => 9];

		$this->controller()->restore(self::RUN);

		$this->assertSame(['trash_pictures' => 3, 'trash_files' => 4, 'trash_bytes' => 905, 'duplicates_removed_pictures' => 2, 'duplicates_removed_files' => 2, 'duplicates_removed_bytes' => 600], $this->statsStore()->rows['alice']['1970-04-26']);
		$this->assertSame(['duplicates_removed_pictures' => 9, 'duplicates_removed_files' => 9, 'duplicates_removed_bytes' => 9], $this->counted());
	}

	// spec: STATS-001.101
	public function testARestoreTakesACopyOffOnlyWhenItsLeadComesBack(): void {
		$backup = $this->folderIds['/Photos/2020/Trip/Backup'];
		$later = 'zyxwvuts87654321';
		$this->log->record('alice', [
			new CleanupEntry($later, 601, 601, $backup, 'Photos/2020/Trip/Backup', 50, self::NOW, CleanupState::Gone),
			new CleanupEntry($later, 601, 602, $backup, 'Photos/2020/Trip/Backup', 7, self::NOW),
		]);
		$this->trashItems->items['alice'][] = new TrashedFile(602, '/Photos/2020/Trip/Backup/IMG_6.JPG.xmp', 100, new \stdClass());
		$this->statsStore()->rows['alice']['1970-04-26'] = ['duplicates_removed_pictures' => 4, 'duplicates_removed_files' => 4, 'duplicates_removed_bytes' => 100];

		$this->controller()->restore($later);

		$this->assertSame(['duplicates_removed_pictures' => 4, 'duplicates_removed_files' => 3, 'duplicates_removed_bytes' => 93], $this->statsStore()->rows['alice']['1970-04-26']);
	}

	// spec: DUPLICATES-006.18
	public function testASecondRestoreTriesOnlyWhatIsLeft(): void {
		$this->controller()->restore(self::RUN);
		$this->trashItems->restored = [];
		$this->trashItems->items['alice'] = [new TrashedFile(504, '/Photos/2020/Trip/Backup/IMG_4.JPG', 100, new \stdClass())];

		$this->assertSame([200, ['restored' => 1, 'gone' => 0, 'failed' => 0]], self::answer($this->controller()->restore(self::RUN)));
		$this->assertSame([504], array_map(static fn (TrashedFile $file): int => $file->fileId, $this->trashItems->restored));
		$this->assertSame([200, ['restored' => 0, 'gone' => 0, 'failed' => 0]], self::answer($this->controller()->restore(self::RUN)));
	}

	// spec: DUPLICATES-006.18
	public function testAnUnknownRunOrAnotherUsersRunIsNotFoundAndProtectedOriginalsRefuse(): void {
		$this->assertSame([404, ['error' => 'notFound']], self::answer($this->controller()->restore('bobsbobsbobsbobs')));
		$this->assertSame([404, ['error' => 'notFound']], self::answer($this->controller()->empty('zzzzzzzzzzzzzzzz')));
		$this->protected = true;
		$this->assertSame([403, ['error' => 'protected']], self::answer($this->controller()->restore(self::RUN)));
		$this->assertSame([], $this->trashItems->restored);
	}

	// spec: DUPLICATES-006.20
	public function testOnlyAnEmptyFolderOfTheRunIsOffered(): void {
		$this->assertSame([200, ['folders' => [['folderId' => $this->folderIds['/Photos/2020/Trip/Backup'], 'path' => 'Photos/2020/Trip/Backup']]]], self::answer($this->controller()->empty(self::RUN)));
	}

	// spec: DUPLICATES-006.20
	public function testAFolderNotEmptyOrNotOfTheRunIsRefusedAndTouchesNothing(): void {
		$this->assertSame([409, ['error' => 'notEmpty']], self::answer($this->controller()->trashFolder(self::RUN, $this->folderIds['/Photos/2020/Other'])));
		$this->assertSame([404, ['error' => 'notFound']], self::answer($this->controller()->trashFolder(self::RUN, $this->folderIds['/Photos/2020/Trip'])));
		$this->assertSame([404, ['error' => 'notFound']], self::answer($this->controller()->trashFolder('zzzzzzzzzzzzzzzz', $this->folderIds['/Photos/2020/Trip/Backup'])));
		$this->addFiles(1, '/Photos/2020/Trip/Backup/new.jpg');
		$this->assertSame([409, ['error' => 'notEmpty']], self::answer($this->controller()->trashFolder(self::RUN, $this->folderIds['/Photos/2020/Trip/Backup'])));
		$this->assertSame([200, ['folders' => []]], self::answer($this->controller()->empty(self::RUN)));
		$this->assertSame([], $this->deleted);
	}

	// spec: DUPLICATES-006.26
	public function testAFolderThatHoldsOnlyWhatTheUserCannotSeeIsNotOfferedAndStays(): void {
		$backup = $this->folderIds['/Photos/2020/Trip/Backup'];
		$this->folderCache()->holding = [$backup];

		$this->assertSame([200, ['folders' => []]], self::answer($this->controller()->empty(self::RUN)));
		$this->assertSame([409, ['error' => 'notEmpty']], self::answer($this->controller()->trashFolder(self::RUN, $backup)));
		$this->assertSame([], $this->deleted);
	}

	// spec: DUPLICATES-006.26
	public function testAFolderWhoseListingFailsStaysAndTheOtherEmptyOneIsStillOffered(): void {
		$backup = $this->folderIds['/Photos/2020/Trip/Backup'];
		$this->addFolders('/Photos/2020/Phone');
		$phone = $this->folderIds['/Photos/2020/Phone'];
		$this->log->record('alice', [new CleanupEntry(self::RUN, 700, 700, $phone, 'Photos/2020/Phone', 1, self::NOW)]);
		$this->listingFailures['/Photos/2020/Trip/Backup'] = new NotPermittedException();

		$this->assertSame([200, ['folders' => [['folderId' => $phone, 'path' => 'Photos/2020/Phone']]]], self::answer($this->controller()->empty(self::RUN)));
		$this->assertSame([409, ['error' => 'unreadable']], self::answer($this->controller()->trashFolder(self::RUN, $backup)));
		$this->assertSame([], $this->deleted);
	}

	// spec: DUPLICATES-006.21
	public function testAnEmptyFolderOfTheRunGoesToTheTrashBin(): void {
		$this->assertSame([200, ['result' => 'trashed']], self::answer($this->controller()->trashFolder(self::RUN, $this->folderIds['/Photos/2020/Trip/Backup'])));
		$this->assertSame(['/Photos/2020/Trip/Backup'], $this->deleted);
	}

	// spec: DUPLICATES-006.20
	public function testALibraryRootThatIsEmptyIsNeverOffered(): void {
		$this->addFolders('/Photos/Root');
		$this->log->record('alice', [new CleanupEntry(self::RUN, 600, 600, $this->folderIds['/Photos/Root'], 'Photos/Root', 1, self::NOW)]);

		$this->assertSame([200, ['folders' => [['folderId' => $this->folderIds['/Photos/2020/Trip/Backup'], 'path' => 'Photos/2020/Trip/Backup']]]], self::answer($this->controller()->empty(self::RUN)));
		$this->assertSame([409, ['error' => 'notEmpty']], self::answer($this->controller()->trashFolder(self::RUN, $this->folderIds['/Photos/Root'])));
	}
}
