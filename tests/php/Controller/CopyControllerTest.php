<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\CopyController;
use OCA\Honeycomb\Tests\Service\Copy\CopyFixture;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

/** The copy routes answer the job and each refusal with its status and code (MOVE-006, APP-004). */
final class CopyControllerTest extends TestCase {
	use CopyFixture;

	/** @param array<string, mixed> $params */
	private function controller(array $params = []): CopyController {
		$this->pair();
		$request = $this->createStub(IRequest::class);
		$request->method('getParam')->willReturnCallback(static fn (string $name): mixed => $params[$name] ?? null);
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->treeUser());
		return new CopyController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $this->planner(), $this->service());
	}

	/** @return array<string, mixed> */
	private static function body(string $target = '/Out'): array {
		return ['target' => $target, 'what' => 'whole', 'conflict' => 'suffix', 'pictures' => [self::pairPicture()]];
	}

	/**
	 * @param \OCP\AppFramework\Http\Response<*, *> $response
	 * @return array{int, mixed}
	 */
	private static function answer(\OCP\AppFramework\Http\Response $response): array {
		self::assertInstanceOf(JSONResponse::class, $response);
		return [$response->getStatus(), $response->getData()];
	}

	// spec: MOVE-006.5
	public function testTheStartAnswersTheRunningJob(): void {
		[$status, $job] = self::answer($this->controller(self::body())->start());

		$this->assertSame(200, $status);
		$this->assertIsArray($job);
		$this->assertSame(['running', 1], [$job['state'], $job['total']]);
	}

	// spec: MOVE-006.4
	public function testBytesOverTheFreeSpaceAnswer507Quota(): void {
		$this->freeSpace = 10;

		$this->assertSame([507, ['error' => 'quota']], self::answer($this->controller(self::body())->start()));
	}

	// spec: MOVE-006.2, MOVE-006.3
	public function testAMissingTargetAnswers404AndAReadOnlyOne403(): void {
		$this->assertSame([404, ['error' => 'folder-not-found']], self::answer($this->controller(self::body('/Nowhere'))->plan()));
		$this->readOnly['/Out'] = true;
		$this->assertSame([403, ['error' => 'folder-not-writable']], self::answer($this->controller(self::body())->start()));
	}

	// spec: MOVE-006.21
	public function testAMalformedRequestAnswers400WithItsReason(): void {
		$this->assertSame([400, ['error' => 'request', 'reason' => 'bad-value']], self::answer($this->controller(['what' => 'all'] + self::body())->start()));
	}

	// spec: MOVE-006.20
	public function testAJobOfNoOneAnswers404JobNotFound(): void {
		$this->assertSame([404, ['error' => 'job-not-found']], self::answer($this->controller()->status(9)));
	}

	// spec: MOVE-006.17
	public function testUndoOfARunningJobAnswers409JobRunning(): void {
		$controller = $this->controller(self::body());
		$controller->start();

		$this->assertSame([409, ['error' => 'job-running']], self::answer($controller->undo(1)));
	}

	// spec: MOVE-006.20
	public function testTheListAnswersTheJobs(): void {
		$controller = $this->controller(self::body());
		$controller->start();

		[$status, $body] = self::answer($controller->list());

		$this->assertSame(200, $status);
		$this->assertIsArray($body);
		$this->assertSame(['jobs' => [$this->service()->status($this->treeUser(), 1)]], $body);
	}

	// spec: MOVE-006.16
	public function testStopAnswersTheStoppedJob(): void {
		$controller = $this->controller(self::body());
		$controller->start();

		[$status, $job] = self::answer($controller->stop(1));

		$this->assertSame(200, $status);
		$this->assertIsArray($job);
		$this->assertSame('stopped', $job['state']);
	}
}
