<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\SelectionFolderPhotosController;
use OCA\Honeycomb\SelectionFolders\PairPhotos;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Listing\EntryFactory;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

/** The files of a pair, read by their ids for the compare and the loupe (SELFOLDERS-003.6, 003.14). */
final class SelectionFolderPhotosControllerTest extends TestCase {
	private function file(int $id, string $path, string $mime = 'image/jpeg', bool $readable = true): File {
		$parent = $this->createStub(Folder::class);
		$parent->method('getPermissions')->willReturn(31);
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn(basename($path));
		$file->method('getPath')->willReturn('/alice/files' . $path);
		$file->method('getMimetype')->willReturn($mime);
		$file->method('getSize')->willReturn(100 + $id);
		$file->method('getMTime')->willReturn(1000 + $id);
		$file->method('getEtag')->willReturn('e' . $id);
		$file->method('isReadable')->willReturn($readable);
		$file->method('getParent')->willReturn($parent);
		return $file;
	}

	private function controller(bool $loggedIn = true): SelectionFolderPhotosController {
		$nodes = [
			7 => $this->file(7, '/Photos/Auswahl/IMG_1.jpg'),
			8 => $this->file(8, '/Photos/hidden/IMG_2.jpg', readable: false),
			9 => $this->file(9, '/Photos/Auswahl/IMG_1.jpg.xmp', 'application/octet-stream'),
			10 => $this->createStub(Folder::class),
			11 => $this->file(11, '/Photos/notes.txt', 'text/plain'),
		];
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $nodes[$id] ?? null);
		$userFolder->method('getRelativePath')->willReturnCallback(static fn (string $path): string => substr($path, strlen('/alice/files')));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $user : null);
		$photos = new PairPhotos(new UserPhotos(new UserFolderResolver($root)), new EntryFactory($this->createStub(IFilesMetadataManager::class), new FakeVisualHashStore(), new FakeFlagStore(), new FakeQualityStore()));
		return new SelectionFolderPhotosController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $photos);
	}

	/** @return array<array-key, mixed> */
	private function answer(array $fileIds): array {
		/** @var mixed $body */
		$body = json_decode($this->controller()->open($fileIds)->render(), true);
		self::assertIsArray($body);
		return $body;
	}

	// spec: SELFOLDERS-003.6
	public function testAnswersTheEntryOfEveryPhotoAndSidecarAsked(): void {
		$entries = $this->answer([7, 9])['entries'];

		self::assertIsArray($entries);
		$this->assertSame(
			[[7, '/Photos/Auswahl/IMG_1.jpg', 107, 'e7'], [9, '/Photos/Auswahl/IMG_1.jpg.xmp', 109, 'e9']],
			array_map(static fn (array $entry): array => [$entry['fileId'], $entry['path'], $entry['size'], $entry['etag']], $entries),
		);
	}

	// spec: SELFOLDERS-003.14
	public function testLeavesOutAGoneForeignUnreadableOrOtherFile(): void {
		$entries = $this->answer([8, 10, 11, 99, 7])['entries'];

		self::assertIsArray($entries);
		$this->assertSame([7], array_column($entries, 'fileId'));
	}

	// spec: SELFOLDERS-003.14
	public function testRefusesAMalformedOrTooLongList(): void {
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->open(['7'])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller()->open(range(1, PairPhotos::MAX_FILES + 1))->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->open([7])->getStatus());
	}

	// spec: SELFOLDERS-003.14
	public function testIsARouteForEveryUserWithTheCsrfCheck(): void {
		$method = new ReflectionMethod(SelectionFolderPhotosController::class, 'open');

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertSame(['verb' => 'POST', 'url' => '/api/v1/selection-folders/photos'], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}
}
