<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\DuplicateFolderKindsController;
use OCA\Honeycomb\Controller\ReadRateLimit;
use OCA\Honeycomb\Controller\WriteRateLimit;
use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Service\Duplicates\FolderKinds;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\Config\IUserConfig;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class DuplicateFolderKindsControllerTest extends TestCase {
	use FakeFiles;

	private const int TRIP_ID = 600;
	private const int CAMERA_ID = 601;

	private FakeFolderKindStore $store;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeFolderKindStore();
	}

	private function controller(bool $loggedIn = true): DuplicateFolderKindsController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			static fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' ? '["/Photos"]' : $default,
		);
		$settings = new SettingsService($config);
		$root = $this->rootWith([
			'/Photos/2020/2020-08 Gardasee' => $this->folder('/Photos/2020/2020-08 Gardasee', fileId: self::TRIP_ID),
			'/Photos/Handy/Camera' => $this->folder('/Photos/Handy/Camera', fileId: self::CAMERA_ID),
			'/Photos/x.jpg' => $this->file(700, '/Photos/x.jpg'),
			'/Archive/x' => $this->folder('/Archive/x', fileId: 602),
		]);
		$kinds = new FolderKinds($this->store, new UserFolderResolver($root), new LibraryRootsGuard($settings));
		$request = $this->createStub(IRequest::class);
		return new DuplicateFolderKindsController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $kinds);
	}

	/**
	 * @return array<string, mixed>
	 * @param Http\Response<*, *> $response
	 */
	private function body(Http\Response $response): array {
		/** @var array<string, mixed> */
		return json_decode($response->render(), true);
	}

	// spec: DUPLICATES-008.7
	public function testAnOverrideWinsAndIsListed(): void {
		$controller = $this->controller();

		$put = $controller->put('Photos/2020/2020-08 Gardasee', 'backup');

		$this->assertSame(Http::STATUS_OK, $put->getStatus());
		$this->assertSame(['folderId' => self::TRIP_ID, 'path' => 'Photos/2020/2020-08 Gardasee', 'kind' => 'backup', 'detected' => 'trip', 'overridden' => true], $this->body($put));
		$this->assertSame(['overrides' => [['folderId' => self::TRIP_ID, 'path' => 'Photos/2020/2020-08 Gardasee', 'kind' => 'backup', 'detected' => 'trip']]], $this->body($controller->kinds()));
		$this->assertSame([self::TRIP_ID => FolderKind::Backup], $this->store->overrides('alice'));
	}

	// spec: DUPLICATES-008.7
	public function testKindNullRemovesTheOverride(): void {
		$controller = $this->controller();
		$controller->put('/Photos/2020/2020-08 Gardasee', 'backup');

		$put = $controller->put('/Photos/2020/2020-08 Gardasee', null);

		$this->assertSame(['folderId' => self::TRIP_ID, 'path' => 'Photos/2020/2020-08 Gardasee', 'kind' => 'trip', 'detected' => 'trip', 'overridden' => false], $this->body($put));
		$this->assertSame(['overrides' => []], $this->body($controller->kinds()));
	}

	// spec: DUPLICATES-008.7
	public function testTheListIsOrderedByPathKeepsFoldersOutsideTheRootsAndSkipsVanishedOnes(): void {
		$this->store->set('alice', self::TRIP_ID, FolderKind::Other);
		$this->store->set('alice', self::CAMERA_ID, FolderKind::Trip);
		$this->store->set('alice', 999, FolderKind::Backup);
		$this->store->set('alice', 602, FolderKind::Import);

		$body = $this->body($this->controller()->kinds());

		$this->assertSame([
			['folderId' => 602, 'path' => 'Archive/x', 'kind' => 'import', 'detected' => 'other'],
			['folderId' => self::TRIP_ID, 'path' => 'Photos/2020/2020-08 Gardasee', 'kind' => 'other', 'detected' => 'trip'],
			['folderId' => self::CAMERA_ID, 'path' => 'Photos/Handy/Camera', 'kind' => 'trip', 'detected' => 'backup'],
		], $body['overrides']);
	}

	/** @return array<string, array{mixed}> */
	public static function badPaths(): array {
		return ['outside the roots' => ['Archive/x'], 'empty' => [''], 'the user folder' => ['/'], 'a dot step' => ['Photos/../Archive/x'], 'no text' => [5]];
	}

	// spec: DUPLICATES-008.8
	#[DataProvider('badPaths')]
	public function testAPathOutsideTheRootsIsABadPath(mixed $path): void {
		$response = $this->controller()->put($path, 'backup');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-path'], $this->body($response));
		$this->assertSame([], $this->store->rows);
	}

	/** @return array<string, array{mixed}> */
	public static function badKinds(): array {
		return ['unknown' => ['holiday'], 'a number' => [3], 'upper case' => ['Backup'], 'empty' => ['']];
	}

	// spec: DUPLICATES-008.9
	#[DataProvider('badKinds')]
	public function testAnUnknownKindIsABadValue(mixed $kind): void {
		$response = $this->controller()->put('Photos/2020/2020-08 Gardasee', $kind);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], $this->body($response));
		$this->assertSame([], $this->store->rows);
	}

	// spec: DUPLICATES-008.10
	public function testAnotherUsersOverrideIsInvisible(): void {
		$this->store->set('bob', self::TRIP_ID, FolderKind::Export);
		$controller = $this->controller();

		$this->assertSame(['overrides' => []], $this->body($controller->kinds()));
		$put = $controller->put('Photos/2020/2020-08 Gardasee', null);
		$this->assertSame(['kind' => 'trip', 'overridden' => false], array_intersect_key($this->body($put), ['kind' => 0, 'overridden' => 0]));
		$this->assertSame([self::TRIP_ID => FolderKind::Export], $this->store->overrides('bob'));
	}

	// spec: DUPLICATES-008.11
	public function testAPathThatIsNoFolderIsNotFound(): void {
		$controller = $this->controller();

		foreach (['Photos/missing', 'Photos/x.jpg'] as $path) {
			$response = $controller->put($path, 'backup');
			$this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus(), $path);
			$this->assertSame(['error' => 'folder-not-found'], $this->body($response));
		}
		$this->assertSame([], $this->store->rows);
	}

	public function testWithoutALoginItAnswersUnauthorized(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false)->kinds()->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false)->put('Photos/2020/2020-08 Gardasee', 'backup')->getStatus());
	}

	public function testTheRoutesAreAReadAndAWriteForEveryUser(): void {
		foreach (['kinds' => ['GET', ReadRateLimit::LIMIT, ReadRateLimit::PERIOD_SECONDS], 'put' => ['PUT', WriteRateLimit::LIMIT, WriteRateLimit::PERIOD_SECONDS]] as $name => [$verb, $limit, $period]) {
			$method = new ReflectionMethod(DuplicateFolderKindsController::class, $name);

			$this->assertSame(['verb' => $verb, 'url' => '/api/v1/duplicates/folder-kinds'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
			$this->assertSame(['limit' => $limit, 'period' => $period], $method->getAttributes(UserRateLimit::class)[0]->getArguments());
			$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		}
	}
}
