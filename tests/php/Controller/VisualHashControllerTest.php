<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\ApiResponse;
use OCA\Honeycomb\Controller\VisualHashController;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Hash\MissingVisualHashes;
use OCA\Honeycomb\Service\Hash\VisualHashService;
use OCA\Honeycomb\Tests\Service\FakeFileIdSearch;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\Settings\FakeRoots;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class VisualHashControllerTest extends TestCase {
	use FakeFiles;
	use FakeRoots;
	use FakeFileIdSearch;

	private const string HASH = '00ff00ff00ff00ff';

	private FakeVisualHashStore $store;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeVisualHashStore();
	}

	/** @param list<string> $roots */
	private function controller(bool $loggedIn = true, ?IRootFolder $root = null, array $roots = []): VisualHashController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		if ($root === null) {
			$userFolder = $this->folder('');
			$find = fn (int $id): ?Node => $id === 7 ? $this->file(7, '/P/A.JPG') : null;
			$userFolder->method('search')->willReturnCallback(self::fileIdSearch($find));
			$root = $this->createStub(IRootFolder::class);
			$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		}
		$folders = new UserFolderResolver($root);
		return new VisualHashController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), new VisualHashService($this->store, new UserPhotos($folders)), new MissingVisualHashes($folders, $this->store), $this->rootsGuard($roots));
	}

	// spec: SETTINGS-001.36
	public function testAFolderOutsideTheLibraryRootsIsABadRequest(): void {
		$response = $this->controller(roots: ['/Photos'])->missing('Docs', '', 1);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertStringContainsString('bad-path', $response->render());
	}

	// spec: SERIES-003.3, SERIES-003.4
	public function testAnswersTheSavedFileIds(): void {
		$response = $this->controller()->save([
			['fileId' => 7, 'etag' => 'etag-7', 'method' => 1, 'hash' => self::HASH],
			['fileId' => 8, 'etag' => 'etag-8', 'method' => 1, 'hash' => self::HASH],
		]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['saved' => [7]], json_decode($response->render(), true));
	}

	// spec: SERIES-003.6
	public function testAMalformedSaveIsABadRequest(): void {
		$response = $this->controller()->save([['fileId' => 7, 'etag' => 'etag-7', 'method' => 1, 'hash' => 'not a hash']]);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame([], $this->store->rows);
	}

	// spec: SERIES-003.7
	public function testWithoutAUserNothingIsWritten(): void {
		$response = $this->controller(false)->save([['fileId' => 7, 'etag' => 'etag-7', 'method' => 1, 'hash' => self::HASH]]);

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
		$this->assertSame([], $this->store->rows);
	}

	public function testTheSaveIsRoutedForUsersWithTheCsrfCheck(): void {
		$method = new ReflectionMethod(VisualHashController::class, 'save');
		$route = $method->getAttributes(FrontpageRoute::class)[0]->getArguments();

		$this->assertSame(['verb' => 'PUT', 'url' => '/api/v1/visual-hashes'], $route);
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}

	// spec: SERIES-003.23
	public function testTheSaveIsLimitedToThreeHundredRequestsAMinutePerUser(): void {
		$limits = (new ReflectionMethod(VisualHashController::class, 'save'))->getAttributes(UserRateLimit::class);

		$this->assertCount(1, $limits);
		$this->assertSame(['limit' => 300, 'period' => 60], $limits[0]->getArguments());
	}

	// spec: SERIES-004.1
	public function testAnswersThePageOfMissingHashes(): void {
		$root = $this->rootWith(['/Photos' => $this->treeOf([$this->file(1, '/Photos/a.JPG')])]);

		$response = $this->controller(root: $root)->missing('Photos', '', 1);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['pictures' => [['fileId' => 1, 'etag' => 'etag-1', 'mtime' => 1_700_000_001, 'path' => '/Photos/a.JPG']], 'nextCursor' => null], json_decode($response->render(), true));
	}

	// spec: SERIES-004.4
	public function testMissingHashesOfAWrongPathOrCursorAreRefused(): void {
		$root = $this->rootWith(['/Photos' => $this->treeOf([$this->file(1, '/Photos/a.JPG')]), '/Locked' => $this->folder('/Locked', false)]);

		$this->assertSame(Http::STATUS_NOT_FOUND, $this->controller(root: $root)->missing('Nowhere', '', 1)->getStatus());
		$this->assertSame(Http::STATUS_FORBIDDEN, $this->controller(root: $root)->missing('Locked', '', 1)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller(root: $root)->missing('Photos', '../a.JPG', 1)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller(root: $root)->missing('Photos', '', 0)->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false, $root)->missing('Photos', '', 1)->getStatus());
	}

	public function testTheMissingHashesAreRoutedForUsers(): void {
		$method = new ReflectionMethod(VisualHashController::class, 'missing');
		$route = $method->getAttributes(FrontpageRoute::class)[0]->getArguments();

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/visual-hashes/missing'], $route);
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
	}
}
