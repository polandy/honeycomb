<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\SearchController;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Search\SearchCursors;
use OCA\Honeycomb\Service\Search\SearchScope;
use OCA\Honeycomb\Service\Search\SearchService;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\FakeHmac;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\Search\FakeSearchRows;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Response;
use OCP\Config\IUserConfig;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Security\ICrypto;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class SearchControllerTest extends TestCase {
	use FakeFiles;

	/** The controller over `/Photos` with `IMG_0042` as a pair, then `$extra` more JPEGs. */
	private function controller(bool $loggedIn = true, int $extra = 0): SearchController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->user() : null);
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			static fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' ? '["/Photos"]' : $default,
		);
		$crypto = $this->createStub(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(static fn (string $message): string => FakeHmac::of($message, binary: true));
		$more = array_map(static fn (int $number): string => sprintf('IMG_%04d.JPG', $number), $extra === 0 ? [] : range(1000, 999 + $extra));
		$rows = (new FakeSearchRows())->add('/Photos', ['IMG_0042.JPG', 'IMG_0042.CR3', 'IMG_0043.JPG', ...$more]);
		$settings = new SettingsService($config);
		$service = new SearchService(new UserFolderResolver($this->rootWith(['/Photos' => $this->folder('/Photos')])), $rows, new SearchCursors($crypto), new SearchScope($settings), $settings, new FakeFlagStore());
		return new SearchController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $service);
	}

	/**
	 * @return array{int, array<string, mixed>} the status and the decoded body of `$response`
	 * @param Response<*, *> $response
	 */
	private static function answer(Response $response): array {
		/** @var array<string, mixed> $body */
		$body = json_decode($response->render(), true, flags: JSON_THROW_ON_ERROR);
		return [$response->getStatus(), $body];
	}

	// spec: SEARCH-004.1
	public function testTheRouteIsAGetForEveryUser(): void {
		$method = new ReflectionMethod(SearchController::class, 'index');

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/search'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
	}

	// spec: SEARCH-004.1
	public function testAnswersOnePageOfMatches(): void {
		[$status, $body] = self::answer($this->controller()->index('0042'));

		$this->assertSame(Http::STATUS_OK, $status);
		/** @var list<array{root: string, folder: string, name: string, files: list<array{name: string}>}> $matches */
		$matches = $body['matches'];
		$this->assertSame([['/Photos', '/Photos', 'IMG_0042', ['IMG_0042.CR3', 'IMG_0042.JPG']]], array_map(static fn (array $match): array => [$match['root'], $match['folder'], $match['name'], array_column($match['files'], 'name')], $matches));
		$this->assertSame([2, null, []], [$body['scanned'], $body['nextCursor'], $body['unreadable']]);
	}

	// spec: SEARCH-004.8, SEARCH-004.10
	public function testRefusesAShortQueryAnUnknownRootAndABadCursor(): void {
		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'bad-value']], self::answer($this->controller()->index('a')));
		$this->assertSame([Http::STATUS_NOT_FOUND, ['error' => 'folder-not-found']], self::answer($this->controller()->index('img', '/Other')));
		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'bad-cursor']], self::answer($this->controller()->index('img', cursor: 'not-a-cursor')));
	}

	// spec: APP-004.17
	public function testPagesByTheCursorAndRefusesAChangedOne(): void {
		$cursor = self::answer($this->controller(extra: 1_500)->index('img'))[1]['nextCursor'];
		$this->assertIsString($cursor);

		$this->assertNull(self::answer($this->controller(extra: 1_500)->index('img', cursor: $cursor))[1]['nextCursor']);
		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'bad-cursor']], self::answer($this->controller(extra: 1_500)->index('img', cursor: $cursor . '0')));
	}

	public function testRefusesAGuest(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->index('img')->getStatus());
	}
}
