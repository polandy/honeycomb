<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\SelectionFoldersController;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\SelectionFolders\CandidateFolders;
use OCA\Honeycomb\SelectionFolders\CopyTrashService;
use OCA\Honeycomb\SelectionFolders\FileNow;
use OCA\Honeycomb\SelectionFolders\FolderTrashService;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\PhotoPlaces;
use OCA\Honeycomb\SelectionFolders\ReadAhead;
use OCA\Honeycomb\SelectionFolders\ReadAheadStates;
use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\SelectionFolders\ScanStart;
use OCA\Honeycomb\SelectionFolders\ServerRun;
use OCA\Honeycomb\SelectionFolders\ServerRuns;
use OCA\Honeycomb\SelectionFolders\TagRunService;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Tests\SelectionFolders\FakeFolderTrasher;
use OCA\Honeycomb\Tests\SelectionFolders\FakeOriginalReader;
use OCA\Honeycomb\Tests\SelectionFolders\FakePhotoReader;
use OCA\Honeycomb\Tests\SelectionFolders\FakeReadAheadStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeScanListing;
use OCA\Honeycomb\Tests\SelectionFolders\FakeScanStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeServerRunStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeUserWork;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Lock\ILockingProvider;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** The endpoints of the selection-folders scan (SELFOLDERS-001, 002, 003). */
final class SelectionFoldersControllerTest extends TestCase {
	use FakeUserConfigValues;
	use TrashServiceFixtures;

	private FakeScanStore $store;
	private FakeServerRunStore $runs;
	private FakeScanListing $listing;
	private FakeOriginalReader $reader;
	private FakeLockingProvider $locks;
	private FakeFolderTrasher $trasher;
	private ?IUser $user;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeScanStore();
		$this->runs = new FakeServerRunStore();
		$this->listing = new FakeScanListing();
		$this->reader = new FakeOriginalReader();
		$this->trasher = new FakeFolderTrasher();
		$this->locks = new FakeLockingProvider();
		$this->listing->folders = [100 => '/selektion-trip-a-2010'];
		$this->listing->addCopy(100, 1, '/selektion-trip-a-2010/a.jpg', 'h1');
		$this->user = $this->userNamed('anna');
	}

	private function userNamed(string $uid): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn($uid);
		return $user;
	}

	private function controller(): SelectionFoldersController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturnCallback(fn (): ?IUser => $this->user);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(500);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturn('scan1');
		$candidates = new class implements CandidateFolders {
			#[\Override]
			public function candidates(IUser $user): array {
				return [['folderId' => 100, 'path' => '/selektion-trip-a-2010', 'name' => 'selektion-trip-a-2010', 'photos' => 1, 'kind' => 'selection']];
			}

			#[\Override]
			public function paths(IUser $user): array {
				return [100 => '/selektion-trip-a-2010'];
			}

			#[\Override]
			public function folder(IUser $user, string $path): array {
				if ($path !== '/Trips/favourites') {
					throw InvalidRequestException::because(Reason::BadPath, 'no folder');
				}
				return ['folderId' => 300, 'path' => '/Trips/favourites', 'name' => 'favourites', 'photos' => 4, 'kind' => null];
			}
		};
		$scans = new ScanService($this->store, $this->listing, new FakePhotoReader(), $time, $random, new FakeVisualHashStore());
		$runs = new ScanRuns($scans, new ScanStart($scans, $this->locks), new ServerRuns($this->runs, new UserJobLock(new FakeLocks(), new LockWait(new FakeClock()), new FakeTransactions(), $this->createStub(LoggerInterface::class)), $time, $random, $this->createStub(LoggerInterface::class)));
		return new SelectionFoldersController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $scans, $runs, $candidates, new TagRunService($this->store, $time, $random), new CopyTrashService($this->store, $this->reader, $this->service([]), $this->originalsGuard(), $time), new FolderTrashService($this->store, $this->trasher, $this->originalsGuard()), new ReadAhead($candidates, $this->listing, new FakePhotoReader(), $this->store, new FakeReadAheadStore(), new ReadAheadStates($this->userConfig()), new FakeVisualHashStore(), new FakeUserWork(), new FakeLockingProvider(), $time), new PhotoPlaces($this->reader));
	}

	/** @return array<array-key, mixed> */
	private static function body(Response $response): array {
		/** @var mixed $body */
		$body = json_decode($response->render(), true);
		self::assertIsArray($body);
		return $body;
	}

	/** The value at the keys, failing where a level is no array. */
	private static function at(mixed $value, string|int ...$keys): mixed {
		foreach ($keys as $key) {
			self::assertIsArray($value);
			/** @var mixed $value */
			$value = $value[$key] ?? null;
		}
		return $value;
	}

	// spec: SELFOLDERS-001.2
	public function testAnswersTheCandidates(): void {
		$response = $this->controller()->candidates();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame('selektion-trip-a-2010', self::at(self::body($response), 'folders', 0, 'name'));
	}

	// spec: SELFOLDERS-002.34
	public function testAnswersHowFarTheReadingAheadIs(): void {
		$this->assertSame(['readAhead' => ['done' => 0, 'total' => 0]], self::body($this->controller()->readAhead()));

		$this->userValues['anna']['selection_read_ahead'] = '{"done":12,"total":50,"complete":false,"nextAt":0}';
		$this->assertSame(['readAhead' => ['done' => 12, 'total' => 50]], self::body($this->controller()->readAhead()));

		$this->userValues['anna']['selection_read_ahead'] = '{"done":50,"total":50,"complete":true,"nextAt":0}';
		$this->assertSame(['readAhead' => null], self::body($this->controller()->readAhead()));
	}

	// spec: SELFOLDERS-001.3
	public function testAnswersAnAddedFolderAndRefusesAPathThatIsNone(): void {
		$this->assertSame(300, self::body($this->controller()->folder('/Trips/favourites'))['folderId']);

		$missing = $this->controller()->folder('/nowhere');
		$this->assertSame(Http::STATUS_BAD_REQUEST, $missing->getStatus());
		$this->assertSame('bad-path', self::body($missing)['reason']);
	}

	// spec: SELFOLDERS-002.14
	public function testStartsRunsAndAnswersTheLatestScan(): void {
		$started = self::body($this->controller()->start([100]));
		$this->assertSame(['scan1', 1], [$started['scanId'], $started['copies']]);

		do {
			$status = self::body($this->controller()->run('scan1'));
		} while ($status['done'] !== true);
		$latest = self::body($this->controller()->latest());

		$this->assertSame('done', $status['pass']);
		$this->assertSame(1, self::at($latest, 'copies', 0, 'fileId'));
		$this->assertSame(500, self::at($latest, 'scan', 'scannedAt'));
	}

	// spec: SELFOLDERS-002.15
	public function testStopEndsTheScan(): void {
		$this->controller()->start([100]);

		$this->assertTrue(self::body($this->controller()->stop('scan1'))['stopped']);
	}

	// spec: SELFOLDERS-002.15
	public function testPausesAndResumesTheRunAndAnswersIt(): void {
		$this->assertNull(self::body($this->controller()->currentRun())['scan']);
		$this->controller()->start([100]);

		$this->assertSame('paused', self::body($this->controller()->pause('scan1'))['state']);
		$this->assertSame('paused', self::at(self::body($this->controller()->currentRun()), 'scan', 'state'));
		$this->assertSame('running', self::body($this->controller()->resume('scan1'))['state']);
	}

	// spec: SELFOLDERS-002.42
	public function testDismissForgetsAnEndedRun(): void {
		$this->controller()->start([100]);
		$this->controller()->stop('scan1');
		$this->assertSame('stopped', self::at(self::body($this->controller()->currentRun()), 'scan', 'state'));

		$this->assertSame(Http::STATUS_OK, $this->controller()->dismissRun()->getStatus());

		$this->assertNull(self::body($this->controller()->currentRun())['scan']);
	}

	// spec: SELFOLDERS-002.41
	public function testAStartWhileAnotherOneListsIsAConflict(): void {
		$this->runs->save('anna', new ServerRun(ScanRuns::KIND, '', RunState::Running, lease: WorkerLease::from('listing', 500)));

		$response = $this->controller()->start([100]);

		$this->assertSame(Http::STATUS_CONFLICT, $response->getStatus());
		$this->assertSame(['error' => 'scan-starting'], self::body($response));
	}

	// spec: SELFOLDERS-002.31
	public function testAStartHoldsTheLockTheReadingAheadGivesWayToWhileItLists(): void {
		$held = [];
		$this->listing->whileListing = function () use (&$held): void {
			$held = $this->locks->held;
		};
		$this->controller()->start([100]);

		$this->assertSame([ScanStart::lockKey('anna') => ILockingProvider::LOCK_SHARED], $held);
		$this->assertSame([], $this->locks->held);
	}

	// spec: SELFOLDERS-002.20
	public function testAMalformedStartIsABadRequestAndStoresNothing(): void {
		foreach ([null, [], [100, 100], range(1, 201), [999], ['a']] as $folders) {
			$response = $this->controller()->start($folders);
			$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus(), var_export($folders, true));
		}
		$this->assertSame([], $this->store->folders('anna'));
	}

	// spec: SELFOLDERS-002.20
	public function testTheScanOfAnotherUserIsNotFound(): void {
		$this->controller()->start([100]);
		$this->user = $this->userNamed('bert');

		foreach ([$this->controller()->run('scan1'), $this->controller()->pause('scan1'), $this->controller()->resume('scan1'), $this->controller()->stop('scan1')] as $response) {
			$this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
			$this->assertSame(['error' => 'scan-not-found'], self::body($response));
		}
	}

	// spec: SELFOLDERS-003.7, SELFOLDERS-003.8
	public function testSetsThePairFlagsAndRefusesAMalformedBody(): void {
		$this->controller()->start([100]);
		$this->controller()->run('scan1');
		$this->controller()->run('scan1');
		$this->controller()->run('scan1');

		$this->assertSame(Http::STATUS_OK, $this->controller()->setPair(1, true)->getStatus());
		$this->assertSame(Http::STATUS_OK, $this->controller()->setPair(1, null, true)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->setPair(1, 'yes')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->setPair(1)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->setPair(2, true)->getStatus());
		$latest = self::body($this->controller()->latest());
		$this->assertSame([true, true], [self::at($latest, 'copies', 0, 'excluded'), self::at($latest, 'copies', 0, 'notACopy')]);
	}

	// spec: SELFOLDERS-003.3, SELFOLDERS-003.10
	public function testSetsAFoldersTickAndTrip(): void {
		$this->controller()->start([100]);

		$this->assertSame(Http::STATUS_OK, $this->controller()->setFolder(100, false, 'Asia 2009')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->setFolder(100, null, 'a/b')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->setFolder(100)->getStatus());
		$latest = self::body($this->controller()->latest());
		$this->assertSame([false, 'Asia 2009'], [self::at($latest, 'folders', 0, 'included'), self::at($latest, 'folders', 0, 'trip')]);
	}

	// spec: SELFOLDERS-003.13
	public function testSwitchesAFoldersKind(): void {
		$this->controller()->start([100]);

		$this->assertSame(Http::STATUS_OK, $this->controller()->setFolder(100, null, null, 'slideshow')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->setFolder(100, null, null, 'doubtful')->getStatus());
		$this->assertSame('slideshow', self::at(self::body($this->controller()->latest()), 'folders', 0, 'kind'));
	}

	public function testAnswersUnauthorizedWithoutAUser(): void {
		$this->user = null;

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller()->latest()->getStatus());
	}

	// spec: SELFOLDERS-001.8
	public function testEveryRouteLivesUnderTheModulesPathAndEveryWriteIsRateLimited(): void {
		$routes = [];
		$unlimited = [];
		foreach ((new \ReflectionClass(SelectionFoldersController::class))->getMethods(\ReflectionMethod::IS_PUBLIC) as $method) {
			foreach ($method->getAttributes(FrontpageRoute::class) as $attribute) {
				/** @var array{verb: string, url: string} $route */
				$route = $attribute->getArguments();
				$routes[] = $route['verb'] . ' ' . $route['url'];
				$this->assertStringStartsWith('/api/v1/selection-folders/', $route['url']);
				if ($route['verb'] !== 'GET' && $method->getAttributes(UserRateLimit::class) === []) {
					$unlimited[] = $route['url'];
				}
			}
		}
		sort($routes);
		$this->assertSame(['/api/v1/selection-folders/places'], $unlimited, 'only the lookup that reads has no limit (ADR 0031)');
		$this->assertSame([
			'DELETE /api/v1/selection-folders/scans/run',
			'GET /api/v1/selection-folders/candidates',
			'GET /api/v1/selection-folders/folder',
			'GET /api/v1/selection-folders/folders/empty',
			'GET /api/v1/selection-folders/read-ahead',
			'GET /api/v1/selection-folders/scans/latest',
			'GET /api/v1/selection-folders/scans/run',
			'GET /api/v1/selection-folders/tag-runs/latest',
			'GET /api/v1/selection-folders/tag-runs/{runId}',
			'POST /api/v1/selection-folders/folders/{folderId}/trash',
			'POST /api/v1/selection-folders/places',
			'POST /api/v1/selection-folders/scans',
			'POST /api/v1/selection-folders/scans/{scanId}/pause',
			'POST /api/v1/selection-folders/scans/{scanId}/resume',
			'POST /api/v1/selection-folders/scans/{scanId}/run',
			'POST /api/v1/selection-folders/scans/{scanId}/stop',
			'POST /api/v1/selection-folders/tag-runs',
			'POST /api/v1/selection-folders/tag-runs/{runId}/log',
			'POST /api/v1/selection-folders/tag-runs/{runId}/removed',
			'POST /api/v1/selection-folders/trash',
			'PUT /api/v1/selection-folders/folders/{folderId}',
			'PUT /api/v1/selection-folders/pairs/{copyId}',
		], $routes);
	}

	/** Scans the fixture folder so the user has a folder and a photo to log. */
	private function scanned(SelectionFoldersController $controller): void {
		$controller->start([100]);
		do {
			$status = self::body($controller->run('scan1'));
		} while ($status['done'] !== true);
	}

	// spec: SELFOLDERS-004.6
	public function testRecordsEntriesAndMarksThemRemoved(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$this->assertSame('scan1', self::body($controller->startTagRun([100]))['runId']);

		$logged = $controller->logTagRun('scan1', [['folderId' => 100, 'fileId' => 1, 'tags' => ['Selektion/trip-a-2010']]]);
		$this->assertSame(Http::STATUS_OK, $logged->getStatus());
		$this->assertSame(['Selektion/trip-a-2010'], self::at(self::body($logged), 'entries', 0, 'tags'));
		$this->assertNull(self::at(self::body($logged), 'entries', 0, 'removedAt'));

		$removed = self::body($controller->removedTagRun('scan1', [1], [100]));
		$this->assertSame(500, self::at($removed, 'entries', 0, 'removedAt'));
		$this->assertSame([], self::at(self::body($controller->latestTagRun()), 'run', 'entries'));
		$this->assertSame(1, self::at(self::body($controller->tagRun('scan1')), 'entries', 0, 'fileId'));
	}

	// spec: SELFOLDERS-005.13
	public function testTheLatestRunAnswersTheOpenEntriesOfEveryRunAndALogOnlyWhatItRecorded(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$this->store->startRun('anna', 'old', [100], 400);
		$this->store->logTags('anna', 'old', [new LogEntry(100, 1, ['Selektion/a'], LogEntry::TAGGED, 401, null), new LogEntry(5, 1, ['Selektion/b'], LogEntry::TAGGED, 401, null)]);
		$this->assertSame([], self::body($controller->startTagRun([100]))['entries']);

		$logged = self::body($controller->logTagRun('scan1', [['folderId' => 100, 'fileId' => 1, 'tags' => ['Selektion/a'], 'action' => 'skipped']]));
		$latest = self::body($controller->latestTagRun());

		$this->assertSame(['skipped'], array_column((array)$logged['entries'], 'action'));
		$this->assertSame('scan1', self::at($latest, 'run', 'runId'));
		$this->assertSame([['tagged', 100], ['skipped', 100]], array_map(static fn (mixed $entry): array => [self::at($entry, 'action'), self::at($entry, 'folderId')], (array)self::at($latest, 'run', 'entries')));
	}

	// spec: SELFOLDERS-004.7
	public function testRemovalMarksTheEntriesOfEveryRunForTheFoldersSentOnly(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$this->store->startRun('anna', 'old', [100], 400);
		$this->store->logTags('anna', 'old', [new LogEntry(100, 1, ['Selektion/a'], LogEntry::TAGGED, 401, null), new LogEntry(5, 1, ['Selektion/b'], LogEntry::TAGGED, 401, null)]);
		$controller->startTagRun([100]);

		$removed = self::body($controller->removedTagRun('scan1', [1], [100]));

		$this->assertSame([[100, 500]], array_map(static fn (mixed $entry): array => [self::at($entry, 'folderId'), self::at($entry, 'removedAt')], (array)$removed['entries']));
		$this->assertSame([500, null], array_map(static fn (LogEntry $entry): ?int => $entry->removedAt, $this->store->logEntries('anna', 'old')));
	}

	// spec: SELFOLDERS-004.13
	public function testAnswersWhereThePhotosLieNowAndLeavesOutTheGoneOnes(): void {
		$this->reader->files[1] = new FileNow('e1', '/Trips/renamed.tif');

		$this->assertSame(['places' => [['fileId' => 1, 'path' => '/Trips/renamed.tif']]], self::body($this->controller()->places([1, 2])));
	}

	// spec: SELFOLDERS-004.13
	public function testRefusesAMalformedListOfPhotos(): void {
		foreach ([null, 'x', [], ['1'], ['a' => 1], array_fill(0, 501, 1)] as $fileIds) {
			$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->places($fileIds)->getStatus(), var_export($fileIds, true));
		}
	}

	// spec: SELFOLDERS-004.11
	public function testAnswersNoLatestRunBeforeOne(): void {
		$this->assertNull(self::body($this->controller()->latestTagRun())['run']);
	}

	// spec: SELFOLDERS-004.11
	public function testRefusesAnotherUsersRun(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$controller->startTagRun([100]);
		$this->user = $this->userNamed('berta');

		foreach ([$controller->tagRun('scan1'), $controller->logTagRun('scan1', [['folderId' => 100, 'fileId' => 1, 'tags' => ['t']]]), $controller->removedTagRun('scan1', [1], [100])] as $response) {
			$this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
		}
		$this->assertSame([], $this->store->logEntries('anna', 'scan1'));
	}

	/** @return iterable<string, array{mixed}> */
	public static function malformedEntries(): iterable {
		yield 'more than 500' => [array_fill(0, 501, ['folderId' => 100, 'fileId' => 1, 'tags' => ['t']])];
		yield 'a file that is no photo' => [[['folderId' => 100, 'fileId' => 99, 'tags' => ['t']]]];
		yield 'an empty tag list' => [[['folderId' => 100, 'fileId' => 1, 'tags' => []]]];
		yield 'a blank tag' => [[['folderId' => 100, 'fileId' => 1, 'tags' => [' ']]]];
		yield 'a folder outside the run' => [[['folderId' => 5, 'fileId' => 1, 'tags' => ['t']]]];
		yield 'an action only the server records' => [[['folderId' => 100, 'fileId' => 1, 'tags' => ['t'], 'action' => 'trashed']]];
		yield 'no entries' => [[]];
		yield 'not a list' => ['x'];
	}

	// spec: SELFOLDERS-004.11
	#[\PHPUnit\Framework\Attributes\DataProvider('malformedEntries')]
	public function testRefusesAMalformedLogAndRecordsNothing(mixed $entries): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$controller->startTagRun([100]);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->logTagRun('scan1', $entries)->getStatus());
		$this->assertSame([], $this->store->logEntries('anna', 'scan1'));
	}

	// spec: SELFOLDERS-004.11
	public function testRefusesARunOverNoFolderOrOneNotScanned(): void {
		$controller = $this->controller();
		$this->scanned($controller);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->startTagRun([])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->startTagRun([100, 100])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->startTagRun([7])->getStatus());
		$controller->startTagRun([100]);
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->removedTagRun('scan1', 'x', [100])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->removedTagRun('scan1', [1])->getStatus());
	}

	// spec: SELFOLDERS-005.9
	public function testTrashAnswersEachCopyFileAndKeepsAPairTheScanDoesNotHold(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$this->reader->files[1] = new FileNow('e1', '/selektion-trip-a-2010/a.jpg');

		$response = $controller->trash([['copy' => [['fileId' => 1, 'etag' => 'e1']], 'original' => ['fileId' => 10, 'etag' => 'e10']]]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['pairs' => [[['fileId' => 1, 'result' => 'notInScan']]], 'freed' => 0], self::body($response));
		$this->assertSame([], $this->trashed);
	}

	// spec: SELFOLDERS-005.10
	public function testTrashRefusesAMalformedBodyWith400(): void {
		$controller = $this->controller();
		$this->scanned($controller);

		foreach ([null, [], 'x', [['copy' => [['fileId' => 1, 'etag' => 'e1']]]]] as $pairs) {
			$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->trash($pairs)->getStatus(), var_export($pairs, true));
		}
		$this->assertCount(1, $this->store->pairs('anna'));
	}

	// spec: SELFOLDERS-001.7, SELFOLDERS-005.10
	public function testTrashAnswers403ProtectedWhileTheOriginalsAreProtected(): void {
		$this->protectOriginals = 'yes';
		$controller = $this->controller();
		$this->scanned($controller);

		$response = $controller->trash([['copy' => [['fileId' => 1, 'etag' => 'e1']], 'original' => ['fileId' => 10, 'etag' => 'e10']]]);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('protected', self::body($response)['error']);
		$this->assertCount(1, $this->store->pairs('anna'));
	}

	// spec: SELFOLDERS-006.7
	public function testListsTheScannedFoldersThatAreReallyEmpty(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$this->trasher->empty = [100 => true];
		$this->store->forgetCopies('anna', [1]);

		$this->assertSame(['folderIds' => [100]], self::body($controller->emptyFolders()));
	}

	// spec: SELFOLDERS-006.8
	public function testTrashesAnEmptyFolderAndAnswersItsId(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$this->store->forgetCopies('anna', [1]);
		$this->trasher->empty = [100 => true];

		$response = $controller->trashFolder(100);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['folderId' => 100], self::body($response));
		$this->assertSame([100], $this->trasher->trashed);
	}

	// spec: SELFOLDERS-006.8
	public function testAFolderThatIsNotEmptyAnswers409NotEmptyAndStays(): void {
		$controller = $this->controller();
		$this->scanned($controller);
		$this->store->forgetCopies('anna', [1]);
		$this->trasher->empty = [100 => false];

		$response = $controller->trashFolder(100);

		$this->assertSame(Http::STATUS_CONFLICT, $response->getStatus());
		$this->assertSame('notEmpty', self::body($response)['error']);
		$this->assertSame([], $this->trasher->trashed);
	}

	// spec: SELFOLDERS-006.8
	public function testAFolderTheUserNeverScannedAnswers404(): void {
		$controller = $this->controller();
		$this->scanned($controller);

		$this->assertSame(Http::STATUS_NOT_FOUND, $controller->trashFolder(999)->getStatus());
		$this->assertSame([], $this->trasher->trashed);
	}

	// spec: SELFOLDERS-006.9
	public function testTheFolderEndpointAnswers403ProtectedWhileTheOriginalsAreProtected(): void {
		$this->protectOriginals = 'yes';
		$controller = $this->controller();
		$this->scanned($controller);
		$this->trasher->empty = [100 => true];

		$response = $controller->trashFolder(100);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('protected', self::body($response)['error']);
		$this->assertSame([], $this->trasher->trashed);
	}
}
