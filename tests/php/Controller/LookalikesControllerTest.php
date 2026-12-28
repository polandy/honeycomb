<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\LookalikesController;
use OCA\Honeycomb\Controller\ReadRateLimit;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\SlottedLock;
use OCA\Honeycomb\Service\Support\UserTurn;
use OCA\Honeycomb\Tests\Service\Duplicates\LookalikesFixture;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class LookalikesControllerTest extends TestCase {
	use LookalikesFixture;

	private const string PAGE = '0123456789abcdef0123456789abcdef';

	#[\Override]
	protected function setUp(): void {
		$this->setUpLookalikes();
		$this->locks = new FakeLocks();
	}

	private function turn(): UserTurn {
		return new UserTurn(new SlottedLock($this->locks, $this->createStub(ITimeFactory::class)), new LockWait(new FakeClock()));
	}

	private FakeLocks $locks;

	private function controller(bool $loggedIn = true): LookalikesController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$request = $this->createStub(IRequest::class);
		return new LookalikesController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $this->lookalikes(), $this->turn(), new UserPhotos(new UserFolderResolver($this->rootWith($this->nodes()))));
	}

	// spec: DUPLICATES-009.1, DUPLICATES-009.4
	public function testAnswersTheCopiesAndTheSimilarPhotosOfAPhoto(): void {
		$this->photo(1, 511, 'IMG_1.jpg', sha: self::SHA, visual: self::ZERO);
		$this->photo(2, 530, 'IMG_1.jpg', sha: self::SHA);
		$this->photo(3, 513, 'IMG_3.jpg', visual: self::bitsOff(5));

		$response = $this->controller()->lookalikes(1);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		/** @var array{fileId: int, lead: int, copies: array{copies: list<array{lead: int}>}, similar: list<array{fileId: int}>, notCompared: int, unreadable: int} $body */
		$body = json_decode($response->render(), true);
		$this->assertSame([1, 1], [$body['fileId'], $body['lead']]);
		$this->assertSame([1, 2], array_column($body['copies']['copies'], 'lead'));
		$this->assertSame([3], array_column($body['similar'], 'fileId'));
		$this->assertSame([0, 0], [$body['notCompared'], $body['unreadable']]);
	}

	// spec: DUPLICATES-009.10
	public function testAFileThatIsNotTheUsersAnswersNotFound(): void {
		$response = $this->controller()->lookalikes(99);

		$this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
		$this->assertSame(['error' => 'image-not-found'], json_decode($response->render(), true));
	}

	// spec: DUPLICATES-009.10
	public function testAPhotoTheUserMayNotReadAnswersForbidden(): void {
		$this->photo(1, 511, 'IMG_1.jpg', visual: self::ZERO);
		$this->unreadablePhotos = [1];

		$response = $this->controller()->lookalikes(1);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame(['error' => 'image-not-readable'], json_decode($response->render(), true));
	}

	// spec: DUPLICATES-009.10
	public function testWithoutALoginItAnswersUnauthorized(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false)->lookalikes(1)->getStatus());
	}

	// spec: DUPLICATES-009.11
	public function testABadScopeAnswersBadRequest(): void {
		$this->photo(1, 511, 'IMG_1.jpg', visual: self::ZERO);

		$response = $this->controller()->lookalikes(1, 'own,friends');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], json_decode($response->render(), true));
	}

	// spec: DUPLICATES-009.15
	public function testAnswersBusyWhileAnotherLookUpOfTheUserComputes(): void {
		$this->photo(1, 511, 'IMG_1.jpg', visual: self::ZERO);
		$response = null;

		$this->turn()->run('lookalikes', 'alice', null, function () use (&$response): void {
			$response = $this->controller()->lookalikes(1, null, self::PAGE);
		});

		$this->assertNotNull($response);
		$this->assertSame(Http::STATUS_CONFLICT, $response->getStatus());
		$this->assertSame(['error' => 'busy'], json_decode($response->render(), true));
		$this->assertSame(Http::STATUS_OK, $this->controller()->lookalikes(1, null, self::PAGE)->getStatus());
		$this->assertSame([], $this->locks->held);
	}

	// spec: DUPLICATES-009.19
	public function testABadPageAnswersBadRequest(): void {
		$this->photo(1, 511, 'IMG_1.jpg', visual: self::ZERO);

		foreach (['', 'page', self::PAGE . '0', strtoupper(self::PAGE), self::PAGE . "\n"] as $page) {
			$response = $this->controller()->lookalikes(1, null, $page);

			$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
			$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], json_decode($response->render(), true));
		}
	}

	public function testTheRouteIsAReadForEveryUser(): void {
		$method = new ReflectionMethod(LookalikesController::class, 'lookalikes');
		$route = $method->getAttributes(FrontpageRoute::class)[0]->getArguments();
		$limit = $method->getAttributes(UserRateLimit::class)[0]->getArguments();

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/photos/{fileId}/lookalikes', 'requirements' => ['fileId' => '\d+']], $route);
		$this->assertSame(['limit' => ReadRateLimit::LIMIT, 'period' => ReadRateLimit::PERIOD_SECONDS], $limit);
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
	}
}
