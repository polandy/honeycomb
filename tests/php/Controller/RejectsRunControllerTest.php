<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\RejectsRunController;
use OCA\Honeycomb\Tests\Service\Trash\RejectsRunFixture;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

final class RejectsRunControllerTest extends TestCase {
	use RejectsRunFixture;

	#[\Override]
	protected function setUp(): void {
		$this->setUpRun();
	}

	// spec: DELETE-005.45
	#[TestWith([2, 12, 'done'])]
	#[TestWith([3, 10, 'running'])]
	public function testAStepStartsNoFurtherChunkAfterThreeSeconds(int $seconds, int $answered, string $state): void {
		$this->rejectedFiles(...range(1, 12));
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', seconds: $seconds);
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));

		$this->assertSame([$state, $answered], self::stateOf($this->controller()->step()));
	}

	// spec: DELETE-005.12, DELETE-005.14, DELETE-005.29, DELETE-005.46
	public function testARunIsStartedStoppedTriedAgainConfirmedForGoodAndDismissed(): void {
		$this->rejectedFiles(1);

		$this->assertSame(['running', 0], self::stateOf($this->controller()->start(self::pictures(1))));
		$this->assertSame(['stopped', 0], self::stateOf($this->controller()->stop()));
		$this->assertSame(['stopped', 0], self::stateOf($this->controller()->retry()));
		$this->assertSame(['stopped', 0], self::stateOf($this->controller()->permanent([1])));
		$this->assertSame(['stopped', 0], self::stateOf($this->controller()->status()));
		$this->assertSame(Http::STATUS_OK, $this->controller()->dismiss()->getStatus());
		$this->assertSame(['run' => null], json_decode($this->controller()->status()->render(), true));
		$this->assertSame([], $this->trashed);
	}

	private function controller(): RejectsRunController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->user());
		$request = $this->createStub(IRequest::class);
		return new RejectsRunController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $this->job());
	}

	/**
	 * The run's state and how many pictures have an answer.
	 * @param Response<*, *> $response
	 * @return array{string, int}
	 */
	private static function stateOf(Response $response): array {
		/** @var array{run: array{state: string, answered: int}} $body */
		$body = json_decode($response->render(), true);
		return [$body['run']['state'], $body['run']['answered']];
	}
}
