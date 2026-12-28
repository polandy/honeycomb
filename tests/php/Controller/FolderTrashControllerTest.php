<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\FolderTrashController;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Folder\FolderContents;
use OCA\Honeycomb\Service\Folder\FolderTrash;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeTrashBinItems;
use OCA\Honeycomb\Tests\Service\Folder\FolderTreeFixture;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCP\App\IAppManager;
use OCP\AppFramework\Http\Response;
use OCP\Config\IUserConfig;
use OCP\IAppConfig;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Share\IManager as IShareManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class FolderTrashControllerTest extends TestCase {
	use FolderTreeFixture;
	use SpacesTrashNames;

	private bool $protected = false;
	private FakeTrashBinItems $trashItems;

	#[\Override]
	protected function setUp(): void {
		$this->trashItems = new FakeTrashBinItems();
		$this->addFiles(10, '/Photos/trip/IMG_1.JPG', '/Photos/trip/notes.txt');
	}

	private function controller(): FolderTrashController {
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturnCallback(fn (string $app, string $key, string $default): string => $key === OriginalsGuard::KEY ? ($this->protected ? OriginalsGuard::ON : OriginalsGuard::OFF) : $default);
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturnCallback(static fn (string $user, string $app, string $key, string $default): string => $key === 'library_roots' ? '["/Photos"]' : $default);
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn(true);
		$logger = $this->createStub(LoggerInterface::class);
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->user());
		$request = $this->createStub(IRequest::class);
		$trash = new FolderTrash($this->resolver(), new SettingsService($userConfig), new OriginalsGuard($appConfig, $logger), new TrashBinGuard($userConfig, $appConfig), $this->trashSpacing(), $apps, $this->trashItems, $logger);
		$contents = new FolderContents($this->resolver(), new FakeFlagStore(), $this->createStub(IShareManager::class));
		return new FolderTrashController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $trash, $contents);
	}

	/**
	 * @return array{int, mixed} the status and the decoded body
	 * @param Response<*, *> $response
	 */
	private static function answer(Response $response): array {
		return [$response->getStatus(), json_decode($response->render(), true, flags: JSON_THROW_ON_ERROR)];
	}

	// spec: DELETE-007.4
	public function testATrashedFolderAnswersTrashed(): void {
		$this->assertSame([200, ['result' => 'trashed']], self::answer($this->controller()->trash($this->folderIds['/Photos/trip'])));
		$this->assertFalse($this->exists('/Photos/trip'));
	}

	// spec: DELETE-007.7
	public function testAPartialDeleteAnswers207WithTheFilesThatStayed(): void {
		$this->stays['/Photos/trip/notes.txt'] = true;

		$this->assertSame([207, ['result' => 'partial', 'stayed' => ['/Photos/trip/notes.txt']]], self::answer($this->controller()->trash($this->folderIds['/Photos/trip'])));
	}

	// spec: DELETE-007.6
	public function testRefusalsAnswerTheirStatusAndCode(): void {
		$this->assertSame([409, ['error' => 'libraryRoot']], self::answer($this->controller()->trash($this->folderIds['/Photos'])));
		$this->assertSame([404, ['error' => 'notFound']], self::answer($this->controller()->trash(424_242)));
		$this->undeletable['/Photos/trip'] = true;
		$this->assertSame([403, ['error' => 'notPermitted']], self::answer($this->controller()->trash($this->folderIds['/Photos/trip'])));
		$this->received['/Photos/trip'] = true;
		$this->assertSame([409, ['error' => 'sharedWithYou']], self::answer($this->controller()->trash($this->folderIds['/Photos/trip'])));
		$this->storages = [];
		$this->received = [];
		$this->undeletable = [];
		$this->assertSame([409, ['error' => 'noTrashBin']], self::answer($this->controller()->trash($this->folderIds['/Photos/trip'])));
		$this->assertSame([], $this->deleted);
	}

	// spec: DELETE-007.6
	public function testProtectedOriginalsAnswer403Protected(): void {
		$this->protected = true;

		$this->assertSame([403, ['error' => 'protected']], self::answer($this->controller()->trash($this->folderIds['/Photos/trip'])));
		$this->assertSame([], $this->deleted);
	}

	// spec: DELETE-007.5
	public function testRestoreAnswersRestoredOrWhyNot(): void {
		$trip = $this->folderIds['/Photos/trip'];
		$this->assertSame([404, ['error' => 'notInTrash']], self::answer($this->controller()->restore($trip)));
		$this->trashItems->items['alice'] = [new TrashedFile($trip, '/Photos/trip', 100, new \stdClass())];
		$this->assertSame([409, ['error' => 'conflict']], self::answer($this->controller()->restore($trip)));
		$this->controller()->trash($trip);
		$this->assertSame([200, ['result' => 'restored']], self::answer($this->controller()->restore($trip)));
	}

	// spec: DELETE-007.8
	public function testTheCountAnswersEveryFigureAndNotFoundForAnUnknownFolder(): void {
		$this->assertSame([200, ['photos' => 1, 'pairs' => 0, 'sidecars' => 0, 'others' => 1, 'subfolders' => 0, 'bytes' => 20, 'picked' => 0, 'shares' => 0]], self::answer($this->controller()->contentsCount($this->folderIds['/Photos/trip'])));
		$this->assertSame([404, ['error' => 'folder-not-found']], self::answer($this->controller()->contentsCount(424_242)));
	}
}
