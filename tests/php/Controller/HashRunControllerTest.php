<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\BackgroundJob\ComputeVisualHashes;
use OCA\Honeycomb\Controller\HashRunController;
use OCA\Honeycomb\Domain\HashRunState;
use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Hash\HashRuns;
use OCA\Honeycomb\Service\Hash\HashRunStates;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCA\Honeycomb\Tests\Service\Settings\FakeRoots;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class HashRunControllerTest extends TestCase {
	use FakeFiles;
	use FakeRoots;
	use FakeUserConfigValues;

	private HashRunStates $states;
	/** @var list<array{string, mixed}> the jobs queued */
	private array $queued = [];

	#[\Override]
	protected function setUp(): void {
		$this->states = new HashRunStates($this->userConfig());
	}

	/** @param list<string> $roots */
	private function controller(array $roots = [], bool $familyQueued = false): HashRunController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->user());
		$root = $this->rootWith([
			'/Photos' => $this->treeOf([$this->file(1, '/Photos/a.JPG')]),
			'/Family' => $this->treeOf([$this->file(2, '/Family/b.JPG')], '/Family'),
			'/Locked' => $this->treeOf([], '/Locked', unreadable: ['/Locked']),
		]);
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('has')->willReturnCallback(static fn (string $class, mixed $argument): bool => $familyQueued && $argument === ['userId' => 'alice', 'path' => '/Family']);
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument): void {
			$this->queued[] = [$class, $argument];
		});
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_800_000_000);
		$runs = new HashRuns(new UserFolderResolver($root), $this->states, $jobs, $time);
		return new HashRunController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $runs, $this->rootsGuard($roots));
	}

	// spec: SERIES-011.10
	public function testAnswersTheRunsOfTheUserSortedByPath(): void {
		$this->states->put('alice', new HashRunState('/Photos', HashRunStatus::Running, cursor: 'a/b.JPG', found: 10, hashed: 4, failed: 1, failedPaths: ['/Photos/x.JPG'], startEtag: 'e', updatedAt: 1_700_000_000));
		$this->states->put('alice', new HashRunState('/Family', HashRunStatus::Failed, reason: 'folder-not-found', updatedAt: 1_700_000_001));

		$response = $this->controller()->runs();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['runs' => [
			['path' => '/Family', 'status' => 'failed', 'found' => 0, 'hashed' => 0, 'failed' => 0, 'listed' => false, 'reason' => 'folder-not-found', 'failedPaths' => [], 'updatedAt' => 1_700_000_001],
			['path' => '/Photos', 'status' => 'running', 'found' => 10, 'hashed' => 4, 'failed' => 1, 'listed' => false, 'reason' => null, 'failedPaths' => ['/Photos/x.JPG'], 'updatedAt' => 1_700_000_000],
		]], json_decode($response->render(), true));
	}

	// spec: SERIES-011.11
	public function testQueuesAPendingRunForEachFolder(): void {
		$this->states->put('alice', new HashRunState('/Photos', HashRunStatus::Done, found: 3, hashed: 3, listed: true, startEtag: 'e', updatedAt: 5));

		$response = $this->controller(familyQueued: true)->queue(['/Photos', 'Family']);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame([[ComputeVisualHashes::class, ['userId' => 'alice', 'path' => '/Photos']]], $this->queued);
		$pending = ['status' => 'pending', 'found' => 0, 'hashed' => 0, 'failed' => 0, 'listed' => false, 'reason' => null, 'failedPaths' => [], 'updatedAt' => 1_800_000_000];
		$this->assertSame(['runs' => [['path' => '/Family'] + $pending, ['path' => '/Photos'] + $pending]], json_decode($response->render(), true));
		$this->assertSame(HashRunStatus::Pending, $this->states->get('alice', '/Photos')?->status);
	}

	/** @return array<string, array{mixed, int, string}> the paths posted, the status and a part of the answer */
	public static function refused(): array {
		return [
			'no path' => [[], Http::STATUS_BAD_REQUEST, 'bad-value'],
			'not a list of strings' => [['/Photos', 7], Http::STATUS_BAD_REQUEST, 'bad-value'],
			'more than twenty' => [array_fill(0, 21, '/Photos'), Http::STATUS_BAD_REQUEST, 'too-many'],
			'a missing folder' => [['/Photos', '/Gone'], Http::STATUS_NOT_FOUND, ''],
			'an unreadable folder' => [['/Locked'], Http::STATUS_FORBIDDEN, ''],
		];
	}

	// spec: SERIES-011.11
	#[DataProvider('refused')]
	public function testARefusedQueueQueuesNothing(mixed $paths, int $status, string $reason): void {
		$response = $this->controller()->queue($paths);

		$this->assertSame($status, $response->getStatus());
		$this->assertStringContainsString($reason, $response->render());
		$this->assertSame([], $this->queued);
		$this->assertSame([], $this->states->all('alice'));
	}

	// spec: SERIES-011.11
	public function testAFolderOutsideTheLibraryRootsIsABadRequest(): void {
		$response = $this->controller(roots: ['/Photos'])->queue(['/Family']);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertStringContainsString('bad-path', $response->render());
		$this->assertSame([], $this->queued);
	}

	public function testIsRoutedForUsers(): void {
		foreach (['runs' => 'GET', 'queue' => 'POST'] as $name => $verb) {
			$method = new ReflectionMethod(HashRunController::class, $name);
			$this->assertSame(['verb' => $verb, 'url' => '/api/v1/visual-hashes/runs'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
			$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		}
	}
}
