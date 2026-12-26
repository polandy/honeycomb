<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Image;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Image\ImageNotFoundException;
use OCA\Honeycomb\Service\Image\ImageNotReadableException;
use OCA\Honeycomb\Service\Image\ImageService;
use OCA\Honeycomb\Tests\Service\FakePreviewLock;
use OCA\Honeycomb\Tests\Service\SharedStorages;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\Storage\IStorage;
use OCP\IPreview;
use OCP\IUser;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ImageServiceTest extends TestCase {
	use SharedStorages;

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	private function image(int $id, string $mime = 'image/jpeg', bool $readable = true, string $name = 'IMG_0001.JPG', ?IStorage $storage = null): File {
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn($name);
		$file->method('getMimetype')->willReturn($mime);
		$file->method('isReadable')->willReturn($readable);
		$file->method('getStorage')->willReturn($storage ?? $this->ownStorage());
		return $file;
	}

	/** @param array<int, Node> $nodes alice's nodes by file id */
	private function service(array $nodes, ?IPreview $preview = null, ?LoggerInterface $logger = null, ?FakePreviewLock $lock = null, ?ITimeFactory $time = null): ImageService {
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $nodes[$id] ?? null);
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		return new ImageService(
			new UserPhotos(new UserFolderResolver($root)),
			$preview ?? $this->createStub(IPreview::class),
			$logger ?? $this->createStub(LoggerInterface::class),
			$lock ?? new FakePreviewLock(),
			$time ?? $this->createStub(ITimeFactory::class),
		);
	}

	// spec: IMAGES-001.8
	public function testFindsAnImageInTheUsersFiles(): void {
		$raw = $this->image(7, 'image/x-dcraw');

		$this->assertSame($raw, $this->service([7 => $raw])->find($this->user(), 7));
	}

	// spec: IMAGES-001.8
	public function testAnIdOutsideTheUsersFilesIsNotFound(): void {
		$this->expectException(ImageNotFoundException::class);

		$this->service([])->find($this->user(), 7);
	}

	// spec: IMAGES-001.8
	public function testAFolderIsNotFound(): void {
		$this->expectException(ImageNotFoundException::class);

		$this->service([7 => $this->createStub(Folder::class)])->find($this->user(), 7);
	}

	// spec: IMAGES-001.8
	public function testAFileThatIsNoImageIsNotFound(): void {
		$this->expectException(ImageNotFoundException::class);

		$this->service([7 => $this->image(7, 'application/pdf')])->find($this->user(), 7);
	}

	// spec: IMAGES-001.13
	public function testFindsARawFileNextcloudDoesNotTypeByName(): void {
		$raw = $this->image(7, 'application/octet-stream', name: 'IMG_0001.CR3');

		$this->assertSame($raw, $this->service([7 => $raw])->find($this->user(), 7));
	}

	// spec: IMAGES-001.13
	public function testAnUntypedFileOfAnotherNameIsNotFound(): void {
		$this->expectException(ImageNotFoundException::class);

		$this->service([7 => $this->image(7, 'application/octet-stream', name: 'backup.bin')])->find($this->user(), 7);
	}

	// spec: IMAGES-001.8
	public function testAnUnreadableImageIsNotReadable(): void {
		$this->expectException(ImageNotReadableException::class);

		$this->service([7 => $this->image(7, readable: false)])->find($this->user(), 7);
	}

	// spec: IMAGES-001.4
	public function testRendersATierAsTheLongEdgeWithoutCropping(): void {
		$file = $this->image(7);
		$rendered = $this->createStub(ISimpleFile::class);
		$preview = $this->createMock(IPreview::class);
		$preview->expects($this->once())->method('getPreview')->with($file, 1024, 1024, false, IPreview::MODE_FILL)->willReturn($rendered);

		$this->assertSame($rendered, $this->service([], $preview)->preview($file, 1024));
	}

	// spec: IMAGES-001.18
	public function testRendersATierAndARawsFullImageWhileHoldingTheFilesLock(): void {
		$lock = new FakePreviewLock();
		$rendered = $this->createStub(ISimpleFile::class);
		$heldWhileRendering = [];
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willReturnCallback(static function () use ($lock, $rendered, &$heldWhileRendering): ISimpleFile {
			$heldWhileRendering[] = $lock->held;
			return $rendered;
		});
		$service = $this->service([], $preview, lock: $lock);

		$service->preview($this->image(7), 256);
		$service->full($this->image(8, 'image/x-dcraw'));

		$this->assertSame([7, 8], $heldWhileRendering);
		$this->assertNull($lock->held);
	}

	/** @return array<string, array{\Throwable}> */
	public static function previewFailures(): array {
		return [
			'no provider' => [new NotFoundException()],
			'an invalid image' => [new \InvalidArgumentException()],
		];
	}

	// spec: IMAGES-001.7
	#[DataProvider('previewFailures')]
	public function testAnImageWithoutAPreviewIsNotFound(\Throwable $failure): void {
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willThrowException($failure);

		$this->expectException(ImageNotFoundException::class);

		$this->service([], $preview)->preview($this->image(7, 'image/x-dcraw'), 256);
	}

	// spec: IMAGES-001.26
	#[DataProvider('previewFailures')]
	public function testABrowserImageWithoutAnyPreviewIsServedAsItself(\Throwable $failure): void {
		$file = $this->image(7);
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willThrowException($failure);

		$this->assertSame($file, $this->service([], $preview)->preview($file, 256));
	}

	// spec: IMAGES-001.25
	public function testATierThatCannotBeRenderedFallsBackToTheNextLargerTier(): void {
		$file = $this->image(7);
		$rendered = $this->createStub(ISimpleFile::class);
		$asked = [];
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willReturnCallback(static function (File $f, int $width) use ($rendered, &$asked): ISimpleFile {
			$asked[] = $width;
			return $width === 256 ? throw new NotFoundException() : $rendered;
		});

		$this->assertSame($rendered, $this->service([], $preview)->preview($file, 256));
		$this->assertSame([256, 1024], $asked);
	}

	// spec: IMAGES-001.25
	public function testTheLargestTierHasNoFallback(): void {
		$asked = [];
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willReturnCallback(static function (File $f, int $width) use (&$asked): never {
			$asked[] = $width;
			throw new NotFoundException();
		});

		try {
			$this->service([], $preview)->preview($this->image(7, 'image/x-dcraw'), 4096);
			$this->fail('Expected ImageNotFoundException');
		} catch (ImageNotFoundException) {
			$this->assertSame([4096], $asked);
		}
	}

	// spec: IMAGES-001.4
	public function testTheFullImageOfAFileTheBrowserShowsIsTheFileItself(): void {
		$file = $this->image(7);
		$preview = $this->createMock(IPreview::class);
		$preview->expects($this->never())->method('getPreview');

		$this->assertSame($file, $this->service([], $preview)->full($file));
	}

	// spec: IMAGES-001.4
	public function testTheFullImageOfARawIsItsLargestPreview(): void {
		$file = $this->image(7, 'image/x-dcraw');
		$rendered = $this->createStub(ISimpleFile::class);
		$preview = $this->createMock(IPreview::class);
		$preview->expects($this->once())->method('getPreview')->with($file, -1, -1, false)->willReturn($rendered);

		$this->assertSame($rendered, $this->service([], $preview)->full($file));
	}

	// spec: IMAGES-001.7
	#[DataProvider('previewFailures')]
	public function testARawWithoutAPreviewHasNoFullImage(\Throwable $failure): void {
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willThrowException($failure);

		$this->expectException(ImageNotFoundException::class);

		$this->service([], $preview)->full($this->image(7, 'image/heic'));
	}

	// spec: IMAGES-001.27
	public function testTheFullImageOfAShareWithoutDownloadIsItsLargestPreviewNotTheOriginal(): void {
		$file = $this->image(7, storage: $this->sharedStorage(download: false));
		$rendered = $this->createStub(ISimpleFile::class);
		$preview = $this->createMock(IPreview::class);
		$preview->expects($this->once())->method('getPreview')->with($file, -1, -1, false)->willReturn($rendered);

		$this->assertSame($rendered, $this->service([], $preview)->full($file));
	}

	// spec: IMAGES-001.27
	public function testTheFullImageOfAShareWithDownloadIsTheFileItself(): void {
		$file = $this->image(7, storage: $this->sharedStorage(download: true));

		$this->assertSame($file, $this->service([])->full($file));
	}

	// spec: IMAGES-001.27
	#[DataProvider('previewFailures')]
	public function testAnImageOfAShareWithoutDownloadIsNeverServedAsItselfWhereNoTierRenders(\Throwable $failure): void {
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willThrowException($failure);

		$this->expectException(ImageNotFoundException::class);

		$this->service([], $preview)->preview($this->image(7, storage: $this->sharedStorage(download: false)), 256);
	}

	// spec: IMAGES-001.27
	public function testAnImageOfAShareWithoutDownloadOrViewingIsNotReadable(): void {
		$viewable = $this->image(7, storage: $this->sharedStorage(download: false));
		$hidden = $this->image(8, storage: $this->sharedStorage(download: false, view: false));
		$service = $this->service([7 => $viewable, 8 => $hidden]);

		$this->assertSame($viewable, $service->find($this->user(), 7));
		$this->expectException(ImageNotReadableException::class);

		$service->find($this->user(), 8);
	}

	// spec: IMAGES-001.10
	public function testWarmsEveryTierOfEachImageAndSkipsWhatItCannotRender(): void {
		$first = $this->image(1);
		$broken = $this->image(2);
		$last = $this->image(4, 'image/x-dcraw');
		$warmed = [];
		$preview = $this->createStub(IPreview::class);
		$lock = new FakePreviewLock();
		$preview->method('generatePreviews')->willReturnCallback(function (File $file, array $specifications) use ($broken, $lock, &$warmed): ISimpleFile {
			$this->assertSame($file->getId(), $lock->held);
			if ($file === $broken) {
				throw new NotFoundException();
			}
			$warmed[$file->getId()] = $specifications;
			return $this->createStub(ISimpleFile::class);
		});
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->exactly(3))->method('debug');

		$nodes = [1 => $first, 2 => $broken, 3 => $this->image(3, readable: false), 4 => $last];
		$this->service($nodes, $preview, logger: $logger, lock: $lock)->warm($this->user(), [1, 2, 3, 5, 4]);

		$tiers = array_map(static fn (int $size): array => ['width' => $size, 'height' => $size, 'crop' => false, 'mode' => IPreview::MODE_FILL], [256, 1024, 4096]);
		$this->assertSame([1 => $tiers, 4 => $tiers], $warmed);
	}

	// spec: IMAGES-001.21
	public function testAWarmRequestStopsStartingFilesOnceItsTimeBudgetIsSpent(): void {
		$warmed = [];
		$preview = $this->createStub(IPreview::class);
		$preview->method('generatePreviews')->willReturnCallback(function (File $file) use (&$warmed): ISimpleFile {
			$warmed[] = $file->getId();
			return $this->createStub(ISimpleFile::class);
		});
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnOnConsecutiveCalls(100, 100, 100 + ImageService::WARM_BUDGET_SECONDS, 100 + ImageService::WARM_BUDGET_SECONDS + 1);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with($this->stringContains('time budget'));

		$nodes = [1 => $this->image(1), 2 => $this->image(2), 3 => $this->image(3)];
		$this->service($nodes, $preview, logger: $logger, time: $time)->warm($this->user(), [1, 2, 3]);

		$this->assertSame([1], $warmed);
	}

	/** @return array<string, array{array<mixed>}> */
	public static function invalidWarmRequests(): array {
		return [
			'a string' => [[1, '2']],
			'zero' => [[0]],
			'not a list' => [['a' => 1]],
			'above the files of one request' => [range(1, ImageService::WARM_LIMIT + 1)],
		];
	}

	/** @param array<mixed> $fileIds */
	// spec: IMAGES-001.11
	#[DataProvider('invalidWarmRequests')]
	public function testAMalformedWarmRequestRendersNothing(array $fileIds): void {
		$preview = $this->createMock(IPreview::class);
		$preview->expects($this->never())->method('generatePreviews');
		$this->expectException(InvalidRequestException::class);

		$this->service([1 => $this->image(1)], $preview)->warm($this->user(), $fileIds);
	}
}
