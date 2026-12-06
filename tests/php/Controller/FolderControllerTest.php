<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\ApiResponse;
use OCA\Honeycomb\Controller\FolderController;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Folder\FolderCreator;
use OCA\Honeycomb\Service\Folder\FolderService;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakePicturesBelow;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\Files\IRootFolder;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use ReflectionMethod;

final class FolderControllerTest extends TestCase {
	use FakeFiles;

	/** @param array<string, mixed> $params the request's query parameters */
	private function controller(IRootFolder $root, ?IUser $user, array $params = []): FolderController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($user);
		$request = $this->createStub(IRequest::class);
		$request->method('getParam')->willReturnCallback(static fn (string $key, mixed $default = null): mixed => $params[$key] ?? $default);
		$folders = new FolderService(new UserFolderResolver($root), new FakePicturesBelow(), $this->createStub(LoggerInterface::class));
		return new FolderController(Application::APP_ID, $request, ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $folders, new FolderCreator(new UserFolderResolver($root)));
	}

	// spec: LISTING-003.1
	public function testReturnsTheChildFoldersAsJson(): void {
		$photos = $this->folder('/Photos');
		$year = $this->folder('/Photos/2024');
		$year->method('getDirectoryListing')->willReturn([]);
		$photos->method('getDirectoryListing')->willReturn([$year]);

		$response = $this->controller($this->rootWith(['/Photos' => $photos]), $this->user())->index('Photos');

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(
			['folders' => [['name' => '2024', 'path' => '/Photos/2024', 'hasSubfolders' => false, 'pictures' => 0, 'picturesBelow' => 0, 'picturesBelowApproximate' => false, 'orphanedSidecars' => 0, 'orphanedSidecarsBelow' => 0]]],
			json_decode($response->render(), true, flags: JSON_THROW_ON_ERROR),
		);
	}

	// spec: LISTING-003.24
	public function testCountsWithTheSentExtensionLists(): void {
		$day = $this->folder('/Photos/Day');
		$day->method('getDirectoryListing')->willReturn([$this->file(1, '/Photos/Day/A.NEF', 'image/x-nikon-nef'), $this->file(2, '/Photos/Day/A.JPG'), $this->file(3, '/Photos/Day/B.TIF', 'image/tiff')]);
		$photos = $this->folder('/Photos');
		$photos->method('getDirectoryListing')->willReturn([$day]);
		$root = $this->rootWith(['/Photos' => $photos]);

		$own = $this->controller($root, $this->user(), ['rawExtensions' => ['cr2'], 'renderedExtensions' => ['jpg', 'tif']])->index('Photos');
		$defaults = $this->controller($root, $this->user())->index('Photos');

		$this->assertStringContainsString('"pictures":2,', $own->render());
		$this->assertStringContainsString('"pictures":1,', $defaults->render());
	}

	// spec: LISTING-003.24
	public function testInvalidExtensionListsAreABadRequest(): void {
		$response = $this->controller($this->rootWith(['/Photos' => $this->folder('/Photos')]), $this->user(), ['rawExtensions' => ['tif'], 'renderedExtensions' => ['tif']])->index('Photos');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	// spec: LISTING-003.3
	public function testAMissingFolderIsNotFound(): void {
		$response = $this->controller($this->rootWith([]), $this->user())->index('Gone');

		$this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
	}

	// spec: LISTING-003.3
	public function testAnUnreadableFolderIsForbidden(): void {
		$response = $this->controller($this->rootWith(['/Photos' => $this->folder('/Photos', false)]), $this->user())->index('Photos');

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
	}

	// spec: LISTING-003.3
	public function testWithoutAUserNothingIsListed(): void {
		$root = $this->createMock(IRootFolder::class);
		$root->expects($this->never())->method('getUserFolder');

		$response = $this->controller($root, null)->index('Photos');

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
	}

	// spec: LISTING-003.3
	public function testIndexIsAGetRouteForEveryUserWithTheCsrfCheck(): void {
		$method = new ReflectionMethod(FolderController::class, 'index');

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertCount(1, $routes);
		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/folders'], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}

	/** A writable `/Photos` that holds `$existing`. */
	private function writablePhotos(array $existing = []): \OCP\Files\Folder {
		$photos = $this->folder('/Photos');
		$photos->method('isCreatable')->willReturn(true);
		$photos->method('nodeExists')->willReturnCallback(static fn (string $name): bool => in_array($name, $existing, true));
		$photos->method('newFolder')->willReturnCallback(fn (string $name): \OCP\Files\Folder => $this->folder("/Photos/$name"));
		return $photos;
	}

	// spec: MOVE-005.17
	public function testCreateAnswers201WithTheNewFolder(): void {
		$response = $this->controller($this->rootWith(['/Photos' => $this->writablePhotos()]), $this->user())->create('/Photos', 'Wedding');

		$this->assertSame(Http::STATUS_CREATED, $response->getStatus());
		$this->assertSame(['folder' => ['name' => 'Wedding', 'path' => '/Photos/Wedding']], json_decode($response->render(), true, flags: JSON_THROW_ON_ERROR));
	}

	/** @return array<string, array{string, string, int, string}> */
	public static function refusals(): array {
		return [
			'taken' => ['/Photos', 'Taken', Http::STATUS_CONFLICT, 'folder-exists'],
			'parent gone' => ['/Gone', 'New', Http::STATUS_NOT_FOUND, 'folder-not-found'],
			'bad name' => ['/Photos', 'a/b', Http::STATUS_BAD_REQUEST, 'request'],
			'read-only' => ['/ReadOnly', 'New', Http::STATUS_FORBIDDEN, 'folder-not-writable'],
			'unreadable' => ['/Secret', 'New', Http::STATUS_FORBIDDEN, 'folder-not-readable'],
		];
	}

	// spec: MOVE-005.17
	#[\PHPUnit\Framework\Attributes\DataProvider('refusals')]
	public function testCreateAnswersEachRefusalWithItsCode(string $parent, string $name, int $status, string $code): void {
		$root = $this->rootWith([
			'/Photos' => $this->writablePhotos(['Taken']),
			'/ReadOnly' => $this->folder('/ReadOnly'),
			'/Secret' => $this->folder('/Secret', false),
		]);

		$response = $this->controller($root, $this->user())->create($parent, $name);

		$this->assertSame($status, $response->getStatus());
		/** @var array{error: string} $body */
		$body = json_decode($response->render(), true, flags: JSON_THROW_ON_ERROR);
		$this->assertSame($code, $body['error']);
	}

	// spec: MOVE-005.17
	public function testCreateWithoutAUserCreatesNothing(): void {
		$root = $this->createMock(IRootFolder::class);
		$root->expects($this->never())->method('getUserFolder');

		$response = $this->controller($root, null)->create('/Photos', 'Wedding');

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
	}

	// spec: MOVE-005.17
	public function testCreateIsARateLimitedPostRouteWithTheCsrfCheck(): void {
		$method = new ReflectionMethod(FolderController::class, 'create');

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertCount(1, $routes);
		$this->assertSame(['verb' => 'POST', 'url' => '/api/v1/folders'], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(\OCP\AppFramework\Http\Attribute\UserRateLimit::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}
}
