<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\ApiError;
use OCA\Honeycomb\Controller\LibraryRejectsController;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Trash\RejectsListing;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakeShares;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCA\Honeycomb\Tests\Service\Settings\FakeRoots;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\Files\Folder;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class LibraryRejectsControllerTest extends TestCase {
	use FakeFiles;
	use FakeRoots;
	use FakeShares;
	use ProtectsOriginals;

	/** @param list<string> $roots */
	private function controller(bool $loggedIn = true, array $roots = []): LibraryRejectsController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$photos = $this->folder('/Photos', fileId: 10);
		$trip = $this->folder('/Photos/Trip', fileId: 11, parent: static fn (): Folder => $photos);
		$jpeg = $this->file(102, '/Photos/Trip/IMG_1.JPG', parent: $trip);
		$trip->method('getDirectoryListing')->willReturn([$jpeg]);
		$library = new FakeLibraryFiles();
		$library->folders = [new LibraryFolder(11, '/Trip', 'etag-11', 31)];
		$library->rejected = [11];
		$flags = new FakeFlagStore();
		$flags->rows[102] = new FileFlag(102, Flag::Rejected, false, 100);
		$resolver = new UserFolderResolver($this->rootWith(['/Photos' => $photos, '/Photos/Trip' => $trip]));
		$listing = new RejectsListing(new LibraryRoot($resolver), $resolver, $library, $this->listedFiles(), $flags, new FakeFolderDoneStore(), $this->userShares(), $this->originalsGuard());
		return new LibraryRejectsController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $listing, $this->rootsGuard($roots));
	}

	// spec: DELETE-005.4
	public function testAnswersTheRejectsOfTheScope(): void {
		$response = $this->controller()->rejects('/Photos', '/Photos/Trip', '1');

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['folders' => [[
			'fileId' => 11, 'path' => '/Photos/Trip', 'done' => false, 'shared' => false, 'writable' => true,
			'pictures' => [['members' => [['fileId' => 102, 'name' => 'IMG_1.JPG', 'size' => 1102, 'etag' => 'etag-102']], 'sidecars' => [], 'keepRaw' => false]],
		]], 'truncated' => false], json_decode($response->render(), true));
	}

	// spec: DELETE-005.4
	public function testTheRootIsTheDefaultFolder(): void {
		/** @var array{folders: list<array{path: string}>} $body */
		$body = json_decode($this->controller()->rejects('/Photos')->render(), true);

		$this->assertSame(['/Photos/Trip'], array_column($body['folders'], 'path'));
	}

	// spec: DELETE-005.6
	public function testARootOutsideTheLibraryRootsOrABadPathIsABadRequest(): void {
		$outside = $this->controller(roots: ['/Archive'])->rejects('/Photos');
		$unknown = $this->controller()->rejects('/Nope');

		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'bad-path']], [$outside->getStatus(), json_decode($outside->render(), true)]);
		$this->assertSame(Http::STATUS_BAD_REQUEST, $unknown->getStatus());
	}

	// spec: DELETE-005.3
	public function testProtectedOriginalsAnswerProtected(): void {
		$this->protectOriginals = 'yes';

		$response = $this->controller()->rejects('/Photos');

		$this->assertSame([Http::STATUS_FORBIDDEN, ['error' => 'protected']], [$response->getStatus(), json_decode($response->render(), true)]);
	}

	// spec: DELETE-005.58
	public function testUnreadableSharesAreAnErrorNeverAnUnsharedFolder(): void {
		$this->shareFailure = new \RuntimeException('shares are down');

		$response = $this->controller()->rejects('/Photos');

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
		/** @var array{error: string} $body */
		$body = json_decode($response->render(), true);
		$this->assertSame(ApiError::Internal->value, $body['error']);
	}

	// spec: DELETE-005.4
	public function testAnswersUnauthorizedWithoutAUser(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->rejects('/Photos')->getStatus());
	}

	// spec: DELETE-005.4
	public function testIsARateLimitedRouteForEveryUser(): void {
		$method = new ReflectionMethod(LibraryRejectsController::class, 'rejects');

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/library/rejects'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(UserRateLimit::class));
	}
}
