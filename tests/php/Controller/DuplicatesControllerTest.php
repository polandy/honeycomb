<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\DuplicatesController;
use OCA\Honeycomb\Controller\ReadRateLimit;
use OCA\Honeycomb\Controller\WriteRateLimit;
use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Service\Duplicates\DuplicateDismissals;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Duplicates\PairRules;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Listing\PhotoFacts;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Trash\CleanupTrash;
use OCA\Honeycomb\Service\Trash\DuplicateTrash;
use OCA\Honeycomb\Tests\Service\FakeCleanupLogStore;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeDuplicateDismissalStore;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeKeptCopies;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakePairRuleStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class DuplicatesControllerTest extends TestCase {
	use FakeFiles;

	private const string SHA = '1111111111111111111111111111111111111111111111111111111111111111';

	private FakeDuplicateDismissalStore $dismissals;
	private FakeKeptCopies $kept;

	#[\Override]
	protected function setUp(): void {
		$this->dismissals = new FakeDuplicateDismissalStore();
		$this->kept = new FakeKeptCopies();
	}

	private function controller(bool $loggedIn = true): DuplicatesController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			static fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' ? '["/Photos"]' : $default,
		);
		$settings = new SettingsService($config);
		$library = new FakeLibraryFiles();
		$library->folders = [new LibraryFolder(501, '/A', 'a', Constants::PERMISSION_ALL), new LibraryFolder(502, '/B', 'b', Constants::PERMISSION_ALL)];
		$library->hashable = [
			['fileId' => 1, 'parent' => 501, 'name' => 'x.jpg', 'size' => 100, 'etag' => 'e1'],
			['fileId' => 2, 'parent' => 502, 'name' => 'x.jpg', 'size' => 100, 'etag' => 'e2'],
		];
		$hashes = new FakeContentHashStore();
		$hashes->rows = [1 => new ContentHash(1, 'e1', 100, self::SHA), 2 => new ContentHash(2, 'e2', 100, self::SHA)];
		$root = $this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 500)]);
		$folders = new UserFolderResolver($root);
		$kinds = new FakeFolderKindStore();
		$finder = new DuplicateFinder($settings, new LibraryRoot($folders), $library, $hashes, new FakeVisualHashStore(), new FakeFlagStore(), new FakeXmpCacheStore(), new PhotoFacts($this->createStub(IFilesMetadataManager::class)), $this->dismissals, $kinds, new PairRules(new FakePairRuleStore(), $settings, $folders, new LibraryRootsGuard($settings), $kinds));
		$request = $this->createStub(IRequest::class);
		return new DuplicatesController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $finder, new LibraryRootsGuard($settings), new DuplicateDismissals($this->dismissals, $this->createStub(ITimeFactory::class)), new CleanupTrash((new \ReflectionClass(DuplicateTrash::class))->newInstanceWithoutConstructor(), new UserPhotos($folders), new FakeCleanupLogStore(), $this->createStub(ISecureRandom::class), $this->createStub(ITimeFactory::class)), $this->kept);
	}

	// spec: DUPLICATES-002.1
	public function testAnswersTheGroupsOfTheLibrary(): void {
		$response = $this->controller()->groups();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		/** @var array{groups: list<array{tier: string, keeper: ?int, rule: ?string, copies: list<array{lead: int, folder: string}>}>, total: int} $body */
		$body = json_decode($response->render(), true);
		$this->assertCount(1, $body['groups']);
		$this->assertSame(1, $body['total']);
		$this->assertSame(['exact', 0, 'oldest'], [$body['groups'][0]['tier'], $body['groups'][0]['keeper'], $body['groups'][0]['rule']]);
		$this->assertSame(['Photos/A', 'Photos/B'], array_column($body['groups'][0]['copies'], 'folder'));
	}

	// spec: DUPLICATES-006.27
	public function testMarksTheCopiesOfThePageThatStayAndAsksForNoOther(): void {
		$this->kept->reasons = [2 => KeptReason::NotPermitted];

		/** @var array{groups: list<array{savedBytes: int, copies: list<array{kept: ?string}>}>} $body */
		$body = json_decode($this->controller()->groups()->render(), true);
		$this->controller()->groups('', 1, 1);

		$this->assertSame([null, 'notPermitted'], array_column($body['groups'][0]['copies'], 'kept'));
		$this->assertSame(0, $body['groups'][0]['savedBytes']);
		$this->assertSame([[1, 2], []], $this->kept->asked);
	}

	// spec: DUPLICATES-002.14
	public function testAnswersThePageAskedForWithTheTotal(): void {
		/** @var array{groups: list<array{id: string}>, total: int} $first */
		$first = json_decode($this->controller()->groups('', 0, 1)->render(), true);
		/** @var array{groups: list<array{id: string}>, total: int} $past */
		$past = json_decode($this->controller()->groups('', 1, 1)->render(), true);

		$this->assertCount(1, $first['groups']);
		$this->assertSame(1, $first['total']);
		$this->assertSame(['groups' => [], 'total' => 1], $past);
	}

	// spec: DUPLICATES-002.14
	public function testALimitOverTheMostIsABadRequest(): void {
		$response = $this->controller()->groups('', 0, 501);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], json_decode($response->render(), true));
	}

	// spec: DUPLICATES-002.9
	public function testAPathOutsideTheLibraryRootsIsABadRequest(): void {
		$response = $this->controller()->groups('/Archive');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-path'], json_decode($response->render(), true));
	}

	public function testWithoutALoginItAnswersUnauthorized(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false)->groups()->getStatus());
	}

	public function testTheRouteIsAReadForEveryUser(): void {
		$method = new ReflectionMethod(DuplicatesController::class, 'groups');
		$route = $method->getAttributes(FrontpageRoute::class)[0]->getArguments();
		$limit = $method->getAttributes(UserRateLimit::class)[0]->getArguments();

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/duplicates'], $route);
		$this->assertSame(['limit' => ReadRateLimit::LIMIT, 'period' => ReadRateLimit::PERIOD_SECONDS], $limit);
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
	}

	// spec: DUPLICATES-005.7
	public function testDismissStoresTheGroupForTheUser(): void {
		$controller = $this->controller();
		$id = self::SHA;

		$response = $controller->dismiss($id);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame([$id], $this->dismissals->fingerprints('alice'));
	}

	// spec: DUPLICATES-005.7
	public function testDismissRefusesAnIdThatIsNoFingerprint(): void {
		$controller = $this->controller();

		$response = $controller->dismiss('x');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], json_decode($response->render(), true));
		$this->assertSame([], $this->dismissals->rows);
	}

	public function testTheDismissRouteIsAWriteForEveryUser(): void {
		$method = new ReflectionMethod(DuplicatesController::class, 'dismiss');
		$route = $method->getAttributes(FrontpageRoute::class)[0]->getArguments();
		$limit = $method->getAttributes(UserRateLimit::class)[0]->getArguments();

		$this->assertSame(['verb' => 'POST', 'url' => '/api/v1/duplicates/dismissals'], $route);
		$this->assertSame(['limit' => WriteRateLimit::LIMIT, 'period' => WriteRateLimit::PERIOD_SECONDS], $limit);
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
	}

	// spec: DUPLICATES-006.8
	public function testTrashRefusesAMalformedGroup(): void {
		$response = $this->controller()->trash([['tier' => 'exact', 'keeper' => [], 'copies' => []]]);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], json_decode($response->render(), true));
	}

	// spec: DUPLICATES-006.17
	public function testTrashRefusesAMalformedRunKey(): void {
		$response = $this->controller()->trash([], 'short');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], json_decode($response->render(), true));
	}

	public function testTheTrashRouteIsAWriteForEveryUser(): void {
		$method = new ReflectionMethod(DuplicatesController::class, 'trash');
		$route = $method->getAttributes(FrontpageRoute::class)[0]->getArguments();
		$limit = $method->getAttributes(UserRateLimit::class)[0]->getArguments();

		$this->assertSame(['verb' => 'POST', 'url' => '/api/v1/duplicates/trash'], $route);
		$this->assertSame(['limit' => WriteRateLimit::LIMIT, 'period' => WriteRateLimit::PERIOD_SECONDS], $limit);
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
	}
}
