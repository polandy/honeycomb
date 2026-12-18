<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\DuplicateFolderPairsController;
use OCA\Honeycomb\Controller\ReadRateLimit;
use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Duplicates\FolderPairFinder;
use OCA\Honeycomb\Service\Duplicates\PairRules;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Listing\PhotoFacts;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeDuplicateDismissalStore;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakePairRuleStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class DuplicateFolderPairsControllerTest extends TestCase {
	use FakeFiles;

	private FakeLibraryFiles $library;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeLibraryFiles();
	}

	/** Three pairs: A–B frees 300 bytes, A–C 200, B–C 100. */
	private function controller(bool $loggedIn = true): DuplicateFolderPairsController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			static fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' ? '["/Photos"]' : $default,
		);
		$settings = new SettingsService($config);
		$this->library->folders = [new LibraryFolder(501, '/A', 'a', Constants::PERMISSION_ALL), new LibraryFolder(502, '/B', 'b', Constants::PERMISSION_ALL), new LibraryFolder(503, '/C', 'c', Constants::PERMISSION_ALL)];
		$hashes = new FakeContentHashStore();
		foreach ([[1, 501, 300, 'ab'], [2, 502, 300, 'ab'], [3, 501, 200, 'ac'], [4, 503, 200, 'ac'], [5, 502, 100, 'bc'], [6, 503, 100, 'bc']] as [$fileId, $parent, $size, $key]) {
			$this->library->hashable[] = ['fileId' => $fileId, 'parent' => $parent, 'name' => "$key.jpg", 'size' => $size, 'etag' => "e$fileId"];
			$hashes->rows[$fileId] = new ContentHash($fileId, "e$fileId", $size, hash('sha256', $key));
		}
		$root = $this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 500)]);
		$folders = new UserFolderResolver($root);
		$kinds = new FakeFolderKindStore();
		$finder = new DuplicateFinder($settings, new LibraryRoot($folders), $this->library, $hashes, new FakeVisualHashStore(), new FakeFlagStore(), new FakeXmpCacheStore(), new PhotoFacts($this->createStub(IFilesMetadataManager::class)), new FakeDuplicateDismissalStore(), $kinds, new PairRules(new FakePairRuleStore(), $settings, $folders, new LibraryRootsGuard($settings), $kinds));
		$request = $this->createStub(IRequest::class);
		return new DuplicateFolderPairsController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), new FolderPairFinder($finder), new LibraryRootsGuard($settings));
	}

	// spec: DUPLICATES-008.18
	public function testAnswersThePageAskedForWithTheTotal(): void {
		$response = $this->controller()->pairs('', 1, 1);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		/** @var array{pairs: list<array{id: string, savedBytes: int}>, total: int} $body */
		$body = json_decode($response->render(), true);
		$this->assertSame([['501-503', 200]], array_map(static fn (array $pair): array => [$pair['id'], $pair['savedBytes']], $body['pairs']));
		$this->assertSame(3, $body['total']);
		$this->assertSame(['pairs' => [], 'total' => 3], json_decode($this->controller()->pairs('', 3, 1)->render(), true));
	}

	// spec: DUPLICATES-008.18
	public function testAPathKeepsOnlyThePairsAtOrBelowIt(): void {
		/** @var array{pairs: list<array{id: string}>, total: int} $body */
		$body = json_decode($this->controller()->pairs('/Photos/A')->render(), true);

		$this->assertSame(['pairs' => [], 'total' => 0], $body);
	}

	/** @return array<string, array{int, int}> */
	public static function badWindows(): array {
		return ['negative offset' => [-1, 1], 'limit 0' => [0, 0], 'limit 501' => [0, 501]];
	}

	// spec: DUPLICATES-008.19
	#[DataProvider('badWindows')]
	public function testABadWindowIsABadRequestBeforeAnythingIsRead(int $offset, int $limit): void {
		$response = $this->controller()->pairs('', $offset, $limit);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], json_decode($response->render(), true));
		$this->assertSame([], $this->library->hashCalls);
	}

	// spec: DUPLICATES-008.19
	public function testAPathOutsideTheLibraryRootsIsABadRequest(): void {
		$response = $this->controller()->pairs('/Archive');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-path'], json_decode($response->render(), true));
	}

	public function testWithoutALoginItAnswersUnauthorized(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false)->pairs()->getStatus());
	}

	public function testTheRouteIsAReadForEveryUser(): void {
		$method = new ReflectionMethod(DuplicateFolderPairsController::class, 'pairs');
		$route = $method->getAttributes(FrontpageRoute::class)[0]->getArguments();
		$limit = $method->getAttributes(UserRateLimit::class)[0]->getArguments();

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/duplicates/folders'], $route);
		$this->assertSame(['limit' => ReadRateLimit::LIMIT, 'period' => ReadRateLimit::PERIOD_SECONDS], $limit);
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
	}
}
