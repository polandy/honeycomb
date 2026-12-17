<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\FlagController;
use OCA\Honeycomb\Controller\WriteRateLimit;
use OCA\Honeycomb\Service\Decision\FlagService;
use OCA\Honeycomb\Service\Flag\FlagLookup;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeUserPhotos;
use OCA\Honeycomb\Tests\Service\StatsFixture;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class FlagControllerTest extends TestCase {
	use FakeUserPhotos;
	use FolderSourceFixture;
	use StatsFixture;

	private const array PICKED = ['fileId' => 7, 'flag' => 'picked', 'keepRaw' => false];

	private FakeFlagStore $store;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeFlagStore();
	}

	private function controller(bool $loggedIn = true): FlagController {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $user : null);
		$service = new FlagService($this->store, $this->userPhotos(7), $this->createStub(ITimeFactory::class), $this->stats());
		return new FlagController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $service, $this->folderSource(flags: $service), new FlagLookup($this->store, $this->userPhotos(7)));
	}

	// spec: DECISIONS-001.23
	public function testASaveAnswersWhatItSavedAndSkipped(): void {
		$response = $this->controller()->save([self::PICKED, ['fileId' => 8, 'flag' => 'rejected', 'keepRaw' => true]]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['saved' => [7], 'skipped' => [['fileId' => 8, 'reason' => 'notFound']]], json_decode($response->render(), true));
	}

	// spec: DECISIONS-001.49
	public function testASaveWithAnImageWritesItsRow(): void {
		$response = $this->controller()->save([self::PICKED]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame([7], array_keys($this->store->rows));
	}

	/** @return array<string, array{int}> */
	public static function notPhotos(): array {
		return ['an XMP sidecar' => [51], 'a text file' => [50]];
	}

	// spec: DECISIONS-001.49
	#[DataProvider('notPhotos')]
	public function testASaveWithAnEntryThatIsNoPhotoIsRefusedNamingItAndWritesNothing(int $fileId): void {
		$response = $this->controller()->save([self::PICKED, ['fileId' => $fileId, 'flag' => 'picked', 'keepRaw' => false]]);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'not-a-photo', 'fileId' => $fileId], json_decode($response->render(), true));
		$this->assertSame([], $this->store->rows);
	}

	// spec: DECISIONS-001.27
	public function testATakeOverAnswersWhatItInserted(): void {
		$response = $this->controller()->takeOver([self::PICKED]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['saved' => [7], 'skipped' => []], json_decode($response->render(), true));
	}

	// spec: DECISIONS-001.40
	public function testSettingTheSidecarEtagsAnswersWhatItSet(): void {
		$this->controller()->save([self::PICKED]);

		$response = $this->controller()->sidecarEtags([['fileId' => 7, 'sidecarEtag' => 'e1'], ['fileId' => 8, 'sidecarEtag' => 'e1']]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['saved' => [7], 'skipped' => [['fileId' => 8, 'reason' => 'notFound']]], json_decode($response->render(), true));
		$this->assertSame('e1', $this->store->rows[7]->sidecarEtag);
	}

	// spec: DECISIONS-001.45
	public function testALookupAnswersTheFlagsAndRefusesAMalformedBody(): void {
		$this->controller()->save([self::PICKED]);

		$response = $this->controller()->lookup([7, 8]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['flags' => [['fileId' => 7, 'flag' => 'picked', 'keepRaw' => false, 'updatedAt' => 0]]], json_decode($response->render(), true));
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->lookup([7, 7])->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->lookup([7])->getStatus());
	}

	// spec: DECISIONS-001.45
	public function testTheLookupIsARouteForEveryUserWithTheCsrfCheck(): void {
		$method = new ReflectionMethod(FlagController::class, 'lookup');

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertCount(1, $routes);
		$this->assertSame(['verb' => 'POST', 'url' => '/api/v1/flags/lookup'], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}

	// spec: DECISIONS-001.51
	public function testASaveTakesTheSaveOrderOfThePage(): void {
		$controller = $this->controller();
		$controller->save([['fileId' => 7, 'flag' => 'rejected', 'keepRaw' => false]], ['session' => 'page-a', 'seq' => 2]);

		$response = $controller->save([self::PICKED], ['session' => 'page-a', 'seq' => 1]);

		$this->assertSame(['saved' => [7], 'skipped' => []], json_decode($response->render(), true));
		$this->assertSame('rejected', $this->store->rows[7]->flag->value);
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->save([self::PICKED], ['session' => 'page-a'])->getStatus());
	}

	// spec: DECISIONS-001.25, DECISIONS-001.40
	public function testAMalformedBodyIsABadRequest(): void {
		$controller = $this->controller();

		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->save([['fileId' => 7]])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->takeOver([['fileId' => 7, 'flag' => 'maybe', 'keepRaw' => false]])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->sidecarEtags([['fileId' => 7, 'sidecarEtag' => 7]])->getStatus());
		$this->assertSame(0, $this->store->writeCalls);
	}

	// spec: DECISIONS-001.26
	public function testWithoutAUserNothingIsWritten(): void {
		$controller = $this->controller(loggedIn: false);

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $controller->save([self::PICKED])->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $controller->takeOver([self::PICKED])->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $controller->sidecarEtags([['fileId' => 7, 'sidecarEtag' => 'e1']])->getStatus());
		$this->assertSame(0, $this->store->writeCalls);
	}

	/** @return array<string, array{string, string, string}> */
	public static function routes(): array {
		return [
			'save' => ['save', 'PUT', '/api/v1/flags'],
			'take over' => ['takeOver', 'POST', '/api/v1/flags/take-over'],
			'sidecar etags' => ['sidecarEtags', 'PUT', '/api/v1/flags/sidecar-etags'],
		];
	}

	// spec: DECISIONS-001.26
	#[DataProvider('routes')]
	public function testEachActionIsARateLimitedRouteForEveryUserWithTheCsrfCheck(string $action, string $verb, string $url): void {
		$method = new ReflectionMethod(FlagController::class, $action);

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertCount(1, $routes);
		$this->assertSame(['verb' => $verb, 'url' => $url], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
		$limits = $method->getAttributes(UserRateLimit::class);
		$this->assertCount(1, $limits);
		$this->assertSame(['limit' => WriteRateLimit::LIMIT, 'period' => WriteRateLimit::PERIOD_SECONDS], $limits[0]->getArguments());
	}
}
