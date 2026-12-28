<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\OrphanedSidecarController;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarScan;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCA\Honeycomb\Tests\Service\Settings\FakeRoots;
use OCA\Honeycomb\Tests\Service\Trash\OrphanedJobFixture;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class OrphanedSidecarControllerTest extends TestCase {
	use FakeRoots;
	use FakeTree;
	use OrphanedJobFixture;
	use RecordsAudit;

	#[\Override]
	protected function setUp(): void {
		$this->setUpJob();
	}

	/** @param list<string> $roots */
	private function controller(bool $trashBin = true, array $roots = [], bool $protected = false): OrphanedSidecarController {
		$this->trashBinOn = $trashBin;
		$this->originalsProtected = $protected;
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->treeUser());
		return new OrphanedSidecarController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), new OrphanedSidecarScan(new UserFolderResolver($this->treeRoot())), $this->job(), $this->rootsGuard($roots));
	}

	/**
	 * The answer's job, failing without one.
	 * @return array<array-key, mixed>
	 * @param \OCP\AppFramework\Http\Response<*, *> $response
	 */
	private static function jobIn(\OCP\AppFramework\Http\Response $response): array {
		$job = self::body($response)['job'] ?? null;
		self::assertIsArray($job);
		return $job;
	}

	/**
	 * @return array<array-key, mixed>
	 * @param \OCP\AppFramework\Http\Response<*, *> $response
	 */
	private static function body(\OCP\AppFramework\Http\Response $response): array {
		/** @var mixed $body */
		$body = json_decode($response->render(), true);
		self::assertIsArray($body);
		return $body;
	}

	// spec: SETTINGS-001.36
	public function testAFolderOutsideTheLibraryRootsIsABadRequest(): void {
		$this->addFiles([1 => '/P/a.xmp']);

		$response = $this->controller(roots: ['/Photos'])->orphaned('/P', '');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertStringContainsString('bad-path', $response->render());
	}

	// spec: XMP-009.3
	public function testAnswersAPageOfOrphanedSidecars(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.JPG', 3 => '/P/b.xmp']);

		$response = $this->controller()->orphaned('/P', '');

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['sidecars' => [['fileId' => 1, 'etag' => 'etag-1', 'path' => '/P/a.xmp', 'size' => 100]], 'nextCursor' => null], json_decode($response->render(), true));
	}

	// spec: XMP-009.5
	public function testAWrongPathOrCursorIsRefused(): void {
		$this->addFiles([1 => '/P/a.xmp']);

		$this->assertSame(Http::STATUS_NOT_FOUND, $this->controller()->orphaned('/Nope', '')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->orphaned('/P', '../x')->getStatus());
	}

	// spec: XMP-009.25, XMP-009.26, XMP-009.29
	public function testStartRunStatusAndDismissDriveTheJob(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.JPG', 3 => '/P/b.xmp']);

		$started = $this->controller()->start('/P', $this->confirmed(1, 3));
		$run = $this->controller()->run();
		$status = self::jobIn($this->controller()->status());
		$dismissed = $this->controller()->dismiss();

		$this->assertSame([Http::STATUS_OK, 'running', 2], [$started->getStatus(), self::jobIn($started)['state'] ?? null, self::jobIn($started)['total'] ?? null]);
		$this->assertSame(['done', 1], [self::jobIn($run)['state'] ?? null, self::jobIn($run)['trashed'] ?? null]);
		$this->assertSame([['fileId' => 3, 'etag' => 'etag-3', 'path' => '/P/b.xmp', 'size' => 300, 'result' => 'notOrphaned']], $status['skipped'] ?? null);
		$this->assertSame(['job' => null], self::body($dismissed));
		$this->assertSame(['job' => null], self::body($this->controller()->status()));
		$this->assertSame([1], $this->trashed);
	}

	// spec: XMP-009.25
	public function testASecondStartWhileOneRunsIsAConflict(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->controller()->start('/P', $this->confirmed(1));

		$response = $this->controller()->start('/P', $this->confirmed(2));

		$this->assertSame([Http::STATUS_CONFLICT, 'job-running'], [$response->getStatus(), self::body($response)['error'] ?? null]);
	}

	// spec: XMP-009.25
	public function testALaterPartAddsToTheJobAndAPartWithoutItIsNotFound(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);

		$lost = $this->controller()->start('/P', $this->confirmed(2), true);
		$this->controller()->start('/P', $this->confirmed(1));
		$added = $this->controller()->start('/P', $this->confirmed(2), true);

		$this->assertSame([Http::STATUS_NOT_FOUND, 'job-not-found'], [$lost->getStatus(), self::body($lost)['error'] ?? null]);
		$this->assertSame([Http::STATUS_OK, 2], [$added->getStatus(), self::jobIn($added)['total'] ?? null]);
	}

	// spec: XMP-009.28
	public function testStopEndsAJobNoWorkerRuns(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->controller()->start('/P', $this->confirmed(1));

		$response = $this->controller()->stop();

		$this->assertSame('stopped', self::jobIn($response)['state'] ?? null);
		$this->assertSame([], $this->trashed);
	}

	// spec: XMP-009.9
	public function testAMalformedListOrADisabledTrashBinIsRefused(): void {
		$this->addFiles([1 => '/P/a.xmp']);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->start('/P', [['fileId' => 1]])->getStatus());
		$this->assertSame(Http::STATUS_CONFLICT, $this->controller(trashBin: false)->start('/P', $this->confirmed(1))->getStatus());
		$this->assertSame([], $this->jobStore->stored);
	}

	// spec: XMP-009.17
	public function testProtectedOriginalsRefuseTheStartWithForbiddenAndTouchNoFile(): void {
		$this->addFiles([1 => '/P/a.xmp']);

		$response = $this->controller(protected: true)->start('/P', $this->confirmed(1));

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('protected', self::body($response)['error'] ?? null);
		$this->assertSame([], $this->jobStore->stored);
	}

	// spec: XMP-009.3, XMP-009.25
	public function testTheEndpointsAreRoutedForUsersAndTheWritesAreLimited(): void {
		$routes = [
			'orphaned' => ['GET', '/api/v1/sidecars/orphaned', false],
			'start' => ['POST', '/api/v1/sidecars/orphaned/job', true],
			'status' => ['GET', '/api/v1/sidecars/orphaned/job', false],
			'run' => ['POST', '/api/v1/sidecars/orphaned/job/run', true],
			'stop' => ['POST', '/api/v1/sidecars/orphaned/job/stop', true],
			'dismiss' => ['DELETE', '/api/v1/sidecars/orphaned/job', true],
		];
		foreach ($routes as $method => [$verb, $url, $limited]) {
			$reflection = new ReflectionMethod(OrphanedSidecarController::class, $method);
			$this->assertSame(['verb' => $verb, 'url' => $url], $reflection->getAttributes(FrontpageRoute::class)[0]->getArguments(), $method);
			$this->assertCount(1, $reflection->getAttributes(NoAdminRequired::class), $method);
			$this->assertCount(0, $reflection->getAttributes(NoCSRFRequired::class), $method);
			$this->assertCount($limited ? 1 : 0, $reflection->getAttributes(UserRateLimit::class), $method);
		}
		$this->assertFalse(method_exists(OrphanedSidecarController::class, 'trash'), 'the old trash route is gone');
	}
}
