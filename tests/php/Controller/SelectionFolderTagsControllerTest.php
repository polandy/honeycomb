<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\SelectionFolderTagsController;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ServerRun;
use OCA\Honeycomb\SelectionFolders\TagFailure;
use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\SelectionFolders\TagRunService;
use OCA\Honeycomb\Tests\SelectionFolders\TagRunsFixture;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;

/** The endpoints of the tag runs (SELFOLDERS-004). */
final class SelectionFolderTagsControllerTest extends TestCase {
	use TagRunsFixture;

	private ?IUser $user = null;

	#[\Override]
	protected function setUp(): void {
		$this->setUpTagRuns('anna', 'berta');
		$this->user = $this->user();
	}

	private function controller(): SelectionFolderTagsController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturnCallback(fn (): ?IUser => $this->user);
		$request = $this->createStub(IRequest::class);
		return new SelectionFolderTagsController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), new TagRunService($this->store, $this->queue, $this->runTime(), $this->createStub(ISecureRandom::class)), $this->tagRuns());
	}

	/**
	 * @return array<array-key, mixed>
	 * @param Response<*, *> $response
	 */
	private static function body(Response $response): array {
		/** @var mixed $body */
		$body = json_decode($response->render(), true);
		self::assertIsArray($body);
		return $body;
	}

	private function started(int ...$fileIds): string {
		$body = self::body($this->controller()->start([100], self::targets('Selektion/a', ...$fileIds)));
		self::assertIsString($body['runId']);
		return $body['runId'];
	}

	// spec: SELFOLDERS-004.17
	public function testStartsPausesResumesAndRunsATagRunAndAnswersIt(): void {
		$this->assertSame(['run' => null], self::body($this->controller()->current()));
		$runId = $this->started(1);

		$this->assertSame('paused', self::body($this->controller()->pause($runId))['state']);
		$this->assertSame('running', self::body($this->controller()->resume($runId))['state']);
		$ended = self::body($this->controller()->run($runId));

		$this->assertSame(['done', 1], [$ended['state'], $ended['done']]);
		$this->assertSame(['run' => $ended], self::body($this->controller()->current()));
		$this->assertSame(Http::STATUS_OK, $this->controller()->dismiss()->getStatus());
		$this->assertSame(['run' => null], self::body($this->controller()->current()));
	}

	// spec: SELFOLDERS-004.5, SELFOLDERS-004.9
	public function testStopsARunAndTriesFailedPhotosAgain(): void {
		$this->assertSame('stopped', self::body($this->controller()->stop($this->started(1)))['state']);

		$this->sidecars->unsaved[2] = TagFailure::ReadOnly;
		$runId = $this->started(2);
		$this->assertSame([['fileId' => 2, 'path' => '/now/2.jpg', 'reason' => 'read-only']], self::body($this->controller()->run($runId))['failed']);
		$this->assertSame('running', self::body($this->controller()->retry($runId))['state']);
	}

	// spec: SELFOLDERS-004.6, SELFOLDERS-004.7, SELFOLDERS-005.13
	public function testTheLatestRunAnswersTheOpenEntriesOfEveryRunForTheScannedFolders(): void {
		$this->assertSame(['run' => null], self::body($this->controller()->latest()));
		$this->store->startRun('anna', 'old', [100], 400);
		$this->store->logTags('anna', 'old', [new LogEntry(100, 1, ['Selektion/a'], LogEntry::TAGGED, 401, null), new LogEntry(5, 1, ['Selektion/b'], LogEntry::TAGGED, 401, null)]);
		$runId = $this->started(2);
		$this->controller()->run($runId);
		$entry = static fn (int $fileId, int $at): array => ['folderId' => 100, 'fileId' => $fileId, 'tags' => ['Selektion/a'], 'action' => 'tagged', 'recordedAt' => $at, 'removedAt' => null];

		$this->assertSame(['run' => ['runId' => $runId, 'folders' => [100], 'startedAt' => 1_000, 'entries' => [$entry(1, 401), $entry(2, 1_000)]]], self::body($this->controller()->latest()));

		$removal = self::body($this->controller()->remove([100]));
		$this->assertSame(['remove', 2], [$removal['mode'], $removal['total']]);
		self::assertIsString($removal['runId']);
		$this->controller()->run($removal['runId']);
		$this->assertSame([[], $removal['runId']], [self::body($this->controller()->latest())['run']['entries'] ?? null, self::body($this->controller()->latest())['run']['runId'] ?? null]);
	}

	// spec: SELFOLDERS-004.11
	public function testTheRunOfAnotherUserIsNotFound(): void {
		$runId = $this->started(1);
		$this->user = $this->user('berta');

		foreach (['run', 'pause', 'resume', 'stop', 'retry'] as $action) {
			$response = $this->controller()->$action($runId);
			$this->assertInstanceOf(Response::class, $response);
			$this->assertSame([Http::STATUS_NOT_FOUND, ['error' => 'tag-run-not-found']], [$response->getStatus(), self::body($response)], $action);
		}
		$this->assertSame('running', $this->tagState());
	}

	// spec: SELFOLDERS-004.18
	public function testAStartDuringAScanIsAConflict(): void {
		$this->scans()->start($this->user(), [100]);

		$response = $this->controller()->start([100], self::targets('Selektion/a', 1));

		$this->assertSame([Http::STATUS_CONFLICT, ['error' => 'scan-on']], [$response->getStatus(), self::body($response)]);
	}

	// spec: SELFOLDERS-004.11
	public function testAStartWhileAnotherOnePreparesIsAConflict(): void {
		$this->runStore->save('anna', new ServerRun(TagRuns::KIND, '', RunState::Running, lease: WorkerLease::from('preparing', $this->clock->now)));

		$response = $this->controller()->start([100], self::targets('Selektion/a', 1));

		$this->assertSame([Http::STATUS_CONFLICT, ['error' => 'tag-run-starting']], [$response->getStatus(), self::body($response)]);
	}

	// spec: SELFOLDERS-004.11
	public function testAMalformedStartIsABadRequest(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->start()->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->remove()->getStatus());
	}

	public function testAnswersUnauthorizedWithoutAUser(): void {
		$this->user = null;

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller()->current()->getStatus());
	}

	// spec: SELFOLDERS-001.8
	public function testEveryRouteLivesUnderTheModulesPathAndEveryWriteIsRateLimited(): void {
		$routes = [];
		foreach ((new \ReflectionClass(SelectionFolderTagsController::class))->getMethods(\ReflectionMethod::IS_PUBLIC) as $method) {
			foreach ($method->getAttributes(FrontpageRoute::class) as $attribute) {
				/** @var array{verb: string, url: string} $route */
				$route = $attribute->getArguments();
				$routes[] = $route['verb'] . ' ' . $route['url'];
				$this->assertSame($route['verb'] !== 'GET', $method->getAttributes(UserRateLimit::class) !== [], $route['url']);
			}
		}
		sort($routes);

		$this->assertSame([
			'DELETE /api/v1/selection-folders/tag-runs/run',
			'GET /api/v1/selection-folders/tag-runs/latest',
			'GET /api/v1/selection-folders/tag-runs/run',
			'POST /api/v1/selection-folders/tag-runs',
			'POST /api/v1/selection-folders/tag-runs/removal',
			'POST /api/v1/selection-folders/tag-runs/{runId}/pause',
			'POST /api/v1/selection-folders/tag-runs/{runId}/resume',
			'POST /api/v1/selection-folders/tag-runs/{runId}/retry',
			'POST /api/v1/selection-folders/tag-runs/{runId}/run',
			'POST /api/v1/selection-folders/tag-runs/{runId}/stop',
		], $routes);
	}
}
