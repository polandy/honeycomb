<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\DuplicateRunController;
use OCA\Honeycomb\Controller\ReadRateLimit;
use OCA\Honeycomb\Controller\WriteRateLimit;
use OCA\Honeycomb\Tests\Service\Duplicates\DuplicateRunTestCase;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use ReflectionMethod;

final class DuplicateRunControllerTest extends DuplicateRunTestCase {
	private function controller(bool $loggedIn = true): DuplicateRunController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $this->alice() : null);
		$request = $this->createStub(IRequest::class);
		return new DuplicateRunController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $this->duplicateRun());
	}

	// spec: DUPLICATES-003.2
	public function testStartAnswersTheRun(): void {
		$response = $this->controller()->start();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		/** @var array{run: array{state: string}} $body */
		$body = json_decode($response->render(), true);
		$this->assertSame('running', $body['run']['state']);
		$this->assertCount(1, $this->jobs);
	}

	// spec: DUPLICATES-003.3
	public function testStopAnswersTheIdleRun(): void {
		$this->queue('/Photos');

		/** @var array{run: array{state: string}} $body */
		$body = json_decode($this->controller()->stop()->render(), true);

		$this->assertSame('idle', $body['run']['state']);
		$this->assertSame([], $this->jobs);
	}

	// spec: DUPLICATES-003.1
	public function testStatusAnswersTheRun(): void {
		/** @var array{run: array{state: string, phases: list<array{phase: string}>}} $body */
		$body = json_decode($this->controller()->status()->render(), true);

		$this->assertSame('idle', $body['run']['state']);
		$this->assertSame(['content', 'rendered', 'raw'], array_column($body['run']['phases'], 'phase'));
	}

	public function testWithoutALoginItAnswersUnauthorized(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false)->status()->getStatus());
	}

	/** @return array<string, array{string, string, array<string, mixed>}> */
	public static function routes(): array {
		return [
			'status' => ['status', 'GET', ['limit' => ReadRateLimit::LIMIT, 'period' => ReadRateLimit::PERIOD_SECONDS]],
			'start' => ['start', 'POST', ['limit' => WriteRateLimit::LIMIT, 'period' => WriteRateLimit::PERIOD_SECONDS]],
			'stop' => ['stop', 'DELETE', ['limit' => WriteRateLimit::LIMIT, 'period' => WriteRateLimit::PERIOD_SECONDS]],
		];
	}

	// spec: DUPLICATES-003.5
	/** @param array<string, mixed> $limit */
	#[DataProvider('routes')]
	public function testTheRoutesAreOpenToEveryUserAndRateLimited(string $method, string $verb, array $limit): void {
		$reflection = new ReflectionMethod(DuplicateRunController::class, $method);

		$this->assertSame(['verb' => $verb, 'url' => '/api/v1/duplicates/run'], $reflection->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertSame($limit, $reflection->getAttributes(UserRateLimit::class)[0]->getArguments());
		$this->assertCount(1, $reflection->getAttributes(NoAdminRequired::class));
	}
}
