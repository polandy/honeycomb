<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\SelectionFoldersController;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\SelectionFolders\CandidateFolders;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\Tests\SelectionFolders\FakePhotoReader;
use OCA\Honeycomb\Tests\SelectionFolders\FakeScanListing;
use OCA\Honeycomb\Tests\SelectionFolders\FakeScanStore;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;

/** The endpoints of the selection-folders scan (SELFOLDERS-001, 002, 003). */
final class SelectionFoldersControllerTest extends TestCase {
	private FakeScanStore $store;
	private FakeScanListing $listing;
	private ?IUser $user;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeScanStore();
		$this->listing = new FakeScanListing();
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
			public function folder(IUser $user, string $path): array {
				if ($path !== '/Trips/favourites') {
					throw InvalidRequestException::because(Reason::BadPath, 'no folder');
				}
				return ['folderId' => 300, 'path' => '/Trips/favourites', 'name' => 'favourites', 'photos' => 4, 'kind' => null];
			}
		};
		$scans = new ScanService($this->store, $this->listing, new FakePhotoReader(), $time, $random);
		return new SelectionFoldersController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $scans, $candidates);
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

		foreach ([$this->controller()->run('scan1'), $this->controller()->stop('scan1')] as $response) {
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

	public function testAnswersUnauthorizedWithoutAUser(): void {
		$this->user = null;

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller()->latest()->getStatus());
	}

	// spec: SELFOLDERS-001.8
	public function testEveryRouteLivesUnderTheModulesPathAndEveryWriteIsRateLimited(): void {
		$routes = [];
		foreach ((new \ReflectionClass(SelectionFoldersController::class))->getMethods(\ReflectionMethod::IS_PUBLIC) as $method) {
			foreach ($method->getAttributes(FrontpageRoute::class) as $attribute) {
				/** @var array{verb: string, url: string} $route */
				$route = $attribute->getArguments();
				$routes[] = $route['verb'] . ' ' . $route['url'];
				$this->assertStringStartsWith('/api/v1/selection-folders/', $route['url']);
				if ($route['verb'] !== 'GET') {
					$this->assertNotEmpty($method->getAttributes(UserRateLimit::class), $route['url']);
				}
			}
		}
		sort($routes);
		$this->assertSame([
			'GET /api/v1/selection-folders/candidates',
			'GET /api/v1/selection-folders/folder',
			'GET /api/v1/selection-folders/scans/latest',
			'POST /api/v1/selection-folders/scans',
			'POST /api/v1/selection-folders/scans/{scanId}/run',
			'POST /api/v1/selection-folders/scans/{scanId}/stop',
			'PUT /api/v1/selection-folders/folders/{folderId}',
			'PUT /api/v1/selection-folders/pairs/{copyId}',
		], $routes);
	}
}
