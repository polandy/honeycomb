<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\RejectsRunController;
use OCA\Honeycomb\Tests\Service\Trash\RejectsRunFixture;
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
	#[TestWith([2, 12])]
	#[TestWith([3, 10])]
	public function testAStepStartsNoFurtherChunkAfterThreeSeconds(int $seconds, int $answered): void {
		$this->rejectedFiles(...range(1, 12));
		$this->nodes[1] = $this->file(1, 'IMG_1.JPG', seconds: $seconds);
		$this->job()->start($this->user(), self::pictures(...range(1, 12)));
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->user());
		$request = $this->createStub(IRequest::class);

		$response = (new RejectsRunController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $this->job()))->step();

		/** @var array{run: array{answered: int}} $body */
		$body = json_decode($response->render(), true);
		$this->assertSame($answered, $body['run']['answered']);
	}
}
