<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\ClientErrorController;
use OCA\Honeycomb\Service\App\ClientErrorLog;
use OCA\Honeycomb\Tests\Service\AuditRecorder;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\IAppConfig;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class ClientErrorControllerTest extends TestCase {
	private AuditRecorder $logger;

	#[\Override]
	protected function setUp(): void {
		$this->logger = new AuditRecorder();
	}

	/** The controller for alice with `client_error_log` set to `$switch`; null is a missing key. */
	private function controller(?string $switch = null, bool $loggedIn = true): ClientErrorController {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $user : null);
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(static fn (string $app, string $key, string $default = ''): string => $switch ?? $default);
		$request = $this->createStub(IRequest::class);
		return new ClientErrorController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), new ClientErrorLog($config, $this->logger));
	}

	/** @return array{name: mixed, message: mixed, stack: mixed, version: mixed, count: mixed} */
	private static function report(): array {
		return ['name' => 'Error', 'message' => 'boom in /Photos/x.jpg', 'stack' => 'Error: boom', 'version' => '0.6.0', 'count' => 1];
	}

	// spec: APP-004.13
	public function testAnswersNoContentAndLogsOneLine(): void {
		$response = $this->controller()->report(...self::report());

		$this->assertSame(Http::STATUS_NO_CONTENT, $response->getStatus());
		$this->assertSame('', $response->render());
		$this->assertSame([['warning', 'honeycomb client error', 'alice', 'boom in <path>']], array_map(static fn (array $record): array => [$record['level'], $record['message'], $record['context']['userId'] ?? null, $record['context']['errorMessage'] ?? null], $this->logger->records));
	}

	// spec: APP-004.16
	public function testRefusesAMalformedReportAndLogsNothing(): void {
		$tooLong = $this->controller()->report(...array_replace(self::report(), ['message' => str_repeat('m', 501)]));
		$wrongType = $this->controller()->report(...array_replace(self::report(), ['count' => '1']));

		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'too-large']], [$tooLong->getStatus(), json_decode($tooLong->render(), true)]);
		$this->assertSame([Http::STATUS_BAD_REQUEST, ['error' => 'request', 'reason' => 'bad-value']], [$wrongType->getStatus(), json_decode($wrongType->render(), true)]);
		$this->assertSame([], $this->logger->records);
	}

	// spec: APP-004.15
	public function testWithTheSwitchOffAnswersNoContentAndLogsNothing(): void {
		$response = $this->controller('no')->report(...self::report());

		$this->assertSame(Http::STATUS_NO_CONTENT, $response->getStatus());
		$this->assertSame([], $this->logger->records);
	}

	public function testWithoutAUserLogsNothing(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->report(...self::report())->getStatus());
		$this->assertSame([], $this->logger->records);
	}

	// spec: APP-004.13
	public function testIsAPostRouteForEveryUserWithTenRequestsAMinute(): void {
		$method = new ReflectionMethod(ClientErrorController::class, 'report');

		$this->assertSame([['verb' => 'POST', 'url' => '/api/v1/client-errors']], array_map(static fn ($route): array => $route->getArguments(), $method->getAttributes(FrontpageRoute::class)));
		$this->assertSame([['limit' => 10, 'period' => 60]], array_map(static fn ($limit): array => $limit->getArguments(), $method->getAttributes(UserRateLimit::class)));
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}
}
