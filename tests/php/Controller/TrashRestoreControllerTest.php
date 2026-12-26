<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\TrashRestoreController;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Trash\RestoreService;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeTrashBinItems;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use ReflectionMethod;

final class TrashRestoreControllerTest extends TestCase {
	use FakeFiles;
	use ProtectsOriginals;

	private FakeTrashBinItems $trash;

	#[\Override]
	protected function setUp(): void {
		$this->trash = new FakeTrashBinItems();
		$this->trash->items['alice'] = [new TrashedFile(7, '/Photos/IMG_0001.JPG', 100, new \stdClass())];
	}

	private function controller(bool $loggedIn = true): TrashRestoreController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$resolver = new UserFolderResolver($this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 10)]));
		$service = new RestoreService($this->trash, new UserPhotos($resolver), new FakeFlagStore(), $this->originalsGuard(), $this->createStub(ITimeFactory::class), new NullLogger());
		return new TrashRestoreController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $service);
	}

	// spec: DELETE-005.16
	public function testAnswersTheResultOfEachFile(): void {
		$response = $this->controller()->restore([[7], [8]]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(
			['pictures' => [[['fileId' => 7, 'result' => 'restored']], [['fileId' => 8, 'result' => 'notInTrash']]]],
			json_decode($response->render(), true),
		);
	}

	// spec: DELETE-005.18
	public function testAnswersTheErrorsOfTheRequestAndTheSwitches(): void {
		$duplicate = $this->controller()->restore([[7, 7]]);
		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'duplicate']], [$duplicate->getStatus(), json_decode($duplicate->render(), true)]);

		$this->trash->disabled = true;
		$this->assertSame(Http::STATUS_CONFLICT, $this->controller()->restore([[7]])->getStatus());

		$this->protectOriginals = 'yes';
		$protected = $this->controller()->restore([[7]]);
		$this->assertSame([Http::STATUS_FORBIDDEN, ['error' => 'protected']], [$protected->getStatus(), json_decode($protected->render(), true)]);
	}

	// spec: DELETE-005.18
	public function testAnswersUnauthorizedWithoutAUser(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->restore([[7]])->getStatus());
		$this->assertSame([], $this->trash->restored);
	}

	// spec: DELETE-005.16
	public function testIsARateLimitedRouteForEveryUserWithTheCsrfCheck(): void {
		$method = new ReflectionMethod(TrashRestoreController::class, 'restore');

		$this->assertSame(['verb' => 'POST', 'url' => '/api/v1/trash/restore'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(UserRateLimit::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}
}
