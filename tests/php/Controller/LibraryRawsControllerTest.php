<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\LibraryRawsController;
use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Trash\RawsListing;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCA\Honeycomb\Tests\Service\Settings\FakeRoots;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\Files\Folder;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Share\IManager as IShareManager;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class LibraryRawsControllerTest extends TestCase {
	use FakeFiles;
	use FakeRoots;
	use ProtectsOriginals;

	/** @param list<string> $roots */
	private function controller(bool $loggedIn = true, array $roots = []): LibraryRawsController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$photos = $this->folder('/Photos', fileId: 10);
		$trip = $this->folder('/Photos/Trip', fileId: 11, parent: static fn (): Folder => $photos);
		$raw = $this->file(101, '/Photos/Trip/IMG_1.CR2', 'image/x-dcraw', parent: $trip);
		$jpeg = $this->file(102, '/Photos/Trip/IMG_1.JPG', parent: $trip);
		$trip->method('getDirectoryListing')->willReturn([$raw, $jpeg]);
		$library = new FakeLibraryFiles();
		$library->folders = [new LibraryFolder(11, '/Trip', 'etag-11', 31)];
		$done = new FakeFolderDoneStore();
		$done->put(new FolderDone(11, 'alice', 1_700_000_000, 1));
		$resolver = new UserFolderResolver($this->rootWith(['/Photos' => $photos, '/Photos/Trip' => $trip]));
		$listing = new RawsListing(new LibraryRoot($resolver), $resolver, $library, $this->listedFiles(), new FakeFlagStore(), $done, $this->createStub(IShareManager::class), $this->originalsGuard());
		return new LibraryRawsController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $listing, $this->rootsGuard($roots));
	}

	// spec: DELETE-006.4
	public function testAnswersTheRawsToDecideOfTheScope(): void {
		$response = $this->controller()->raws('/Photos', '/Photos/Trip', '1');

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['folders' => [[
			'fileId' => 11, 'path' => '/Photos/Trip', 'shared' => false, 'writable' => true,
			'pictures' => [[
				'raw' => ['fileId' => 101, 'name' => 'IMG_1.CR2', 'size' => 1101, 'etag' => 'etag-101'],
				'rendered' => ['fileId' => 102, 'name' => 'IMG_1.JPG', 'size' => 1102, 'etag' => 'etag-102'],
				'sidecars' => [], 'keepRaw' => false, 'flag' => 'unflagged',
			]],
		]], 'truncated' => false], json_decode($response->render(), true));
	}

	// spec: DELETE-006.6
	public function testARootOutsideTheLibraryRootsIsABadRequest(): void {
		$outside = $this->controller(roots: ['/Archive'])->raws('/Photos');

		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'bad-path']], [$outside->getStatus(), json_decode($outside->render(), true)]);
	}

	// spec: DELETE-006.3
	public function testProtectedOriginalsAnswerProtected(): void {
		$this->protectOriginals = 'yes';

		$response = $this->controller()->raws('/Photos');

		$this->assertSame([Http::STATUS_FORBIDDEN, ['error' => 'protected']], [$response->getStatus(), json_decode($response->render(), true)]);
	}

	// spec: DELETE-006.4
	public function testAnswersUnauthorizedWithoutAUser(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->raws('/Photos')->getStatus());
	}

	// spec: DELETE-006.4
	public function testIsARateLimitedRouteForEveryUser(): void {
		$method = new ReflectionMethod(LibraryRawsController::class, 'raws');

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/library/raws'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(UserRateLimit::class));
	}
}
