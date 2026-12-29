<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Trash\RestoreResult;
use OCA\Honeycomb\Service\Trash\RestoreService;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeTrashBinItems;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCA\Honeycomb\Tests\Service\ReasonOf;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class RestoreServiceTest extends TestCase {
	use FakeFiles;
	use ProtectsOriginals;

	private const int NOW = 1_700_000_500;

	private FakeTrashBinItems $trash;
	private FakeFlagStore $flags;

	#[\Override]
	protected function setUp(): void {
		$this->trash = new FakeTrashBinItems();
		$this->flags = new FakeFlagStore();
	}

	// spec: DELETE-005.16
	public function testRestoresEachPictureAndRejectsItsMembersAgain(): void {
		$this->trashed(101, '/Photos/Trip/IMG_1.CR2');
		$this->trashed(102, '/Photos/Trip/IMG_1.JPG');
		$this->trashed(103, '/Photos/Trip/IMG_1.CR2.xmp');
		$this->trashed(104, '/Photos/Trip/IMG_2.JPG');

		$results = $this->service()->restore($this->user(), [[101, 102, 103], [104]]);

		$this->assertSame([
			[[101, 'restored'], [102, 'restored'], [103, 'restored']],
			[[104, 'restored']],
		], self::plain($results));
		$this->assertSame([101, 102, 103, 104], array_map(static fn (TrashedFile $file): int => $file->fileId, $this->trash->restored));
		$this->assertSame([101, 102, 104], array_keys($this->flags->rows));
		foreach ($this->flags->rows as $row) {
			$this->assertSame([Flag::Rejected, false, self::NOW, 'alice'], [$row->flag, $row->keepRaw, $row->updatedAt, $row->updatedBy]);
		}
	}

	// spec: DELETE-005.16
	public function testTheNewestItemOfAFileIdComesBack(): void {
		$this->trashed(301, '/Photos/Trip/OLD.JPG', 100);
		$this->trashed(301, '/Photos/Trip/NEW.JPG', 200);
		$this->trashed(301, '/Photos/Trip/MID.JPG', 150);

		$this->service()->restore($this->user(), [[301]]);

		$this->assertSame(['/Photos/Trip/NEW.JPG'], array_map(static fn (TrashedFile $file): string => $file->originalPath, $this->trash->restored));
	}

	// spec: DELETE-005.17
	public function testAPictureWithAFailedCheckStaysInTheTrashWhole(): void {
		$this->trashed(201, '/Photos/Trip/A.CR2');
		$this->trashed(203, '/Photos/Trip/TAKEN.JPG');
		$this->trashed(204, '/Photos/Trip/TAKEN.CR2');
		$this->trashed(205, '/Photos/Gone/C.JPG');
		$this->trashed(206, '/Photos/Locked/D.JPG');
		$this->trash->items['bob'] = [new TrashedFile(207, '/Photos/Trip/E.JPG', 100, new \stdClass())];

		$results = $this->service()->restore($this->user(), [[201, 202], [204, 203], [205], [206], [207]]);

		$this->assertSame([
			[[201, 'skipped'], [202, 'notInTrash']],
			[[204, 'skipped'], [203, 'conflict']],
			[[205, 'folderGone']],
			[[206, 'notPermitted']],
			[[207, 'notInTrash']],
		], self::plain($results));
		$this->assertSame([], $this->trash->restored);
		$this->assertSame([], $this->flags->rows);
	}

	// spec: DELETE-005.17
	public function testARestoreFailingPartWaySkipsTheRestOfThePicture(): void {
		$this->trashed(401, '/Photos/Trip/F.CR2');
		$this->trashed(402, '/Photos/Trip/F.JPG');
		$this->trashed(403, '/Photos/Trip/F.CR2.xmp');
		$this->trashed(404, '/Photos/Trip/G.JPG');
		$this->trashed(405, '/Photos/Trip/H.JPG');
		$this->trash->failures = [402 => new \RuntimeException('storage gone'), 404 => new NotPermittedException('no')];

		$results = $this->service()->restore($this->user(), [[401, 402, 403], [404], [405]]);

		$this->assertSame([
			[[401, 'restored'], [402, 'failed'], [403, 'skipped']],
			[[404, 'notPermitted']],
			[[405, 'restored']],
		], self::plain($results));
		$this->assertSame([401, 405], array_keys($this->flags->rows));
	}

	// spec: DELETE-006.13
	public function testARawComesBackWithTheFlagOfItsJpegNotRejected(): void {
		$this->trashed(101, '/Photos/Trip/IMG_1.CR2');
		$this->trashed(103, '/Photos/Trip/IMG_1.CR2.xmp');
		$this->trashed(104, '/Photos/Trip/IMG_2.CR2');
		$this->flags->rows[102] = new FileFlag(102, Flag::Picked, false, 1, 'bob');

		$results = $this->service(['/Photos/Trip/IMG_1.JPG' => $this->file(102, '/Photos/Trip/IMG_1.JPG')])->restore($this->user(), [['files' => [101, 103], 'keep' => [102]], ['files' => [104], 'keep' => [105]]]);

		$this->assertSame([[[101, 'restored'], [103, 'restored']], [[104, 'restored']]], self::plain($results));
		$this->assertSame([102, 101], array_keys($this->flags->rows));
		$this->assertSame([Flag::Picked, false, self::NOW, 'alice'], [$this->flags->rows[101]->flag, $this->flags->rows[101]->keepRaw, $this->flags->rows[101]->updatedAt, $this->flags->rows[101]->updatedBy]);
	}

	// spec: DELETE-006.15
	public function testAKeepTheUserDoesNotReachGivesNoFlag(): void {
		$this->trashed(101, '/Photos/Trip/IMG_1.CR2');
		$this->trashed(104, '/Photos/Trip/IMG_2.CR2');
		$this->flags->rows[102] = new FileFlag(102, Flag::Rejected, false, 1, 'alice');
		$this->flags->rows[157] = new FileFlag(157, Flag::Picked, true, 1, 'bob');

		$results = $this->service(['/Photos/Trip/IMG_1.JPG' => $this->file(102, '/Photos/Trip/IMG_1.JPG')])->restore($this->user(), [['files' => [101], 'keep' => [157]], ['files' => [104], 'keep' => [157, 102]]]);

		$this->assertSame([[[101, 'restored']], [[104, 'restored']]], self::plain($results));
		$this->assertSame([102, 157, 104], array_keys($this->flags->rows));
		$this->assertSame(Flag::Rejected, $this->flags->rows[104]->flag);
		$this->assertSame([[102]], $this->flags->findCalls);
	}

	// spec: DELETE-002.43
	public function testAChosenPhotoComesBackWithTheFlagItHadNotRejected(): void {
		foreach ([101, 102, 103] as $fileId) {
			$this->trashed($fileId, "/Photos/Trip/IMG_$fileId.JPG");
		}

		$results = $this->service()->restore($this->user(), [['files' => [101], 'flag' => 'picked'], ['files' => [102], 'flag' => 'unflagged'], ['files' => [103], 'flag' => 'rejected']]);

		$this->assertSame([[[101, 'restored']], [[102, 'restored']], [[103, 'restored']]], self::plain($results));
		$this->assertSame([101 => Flag::Picked, 103 => Flag::Rejected], array_map(static fn (FileFlag $row): Flag => $row->flag, $this->flags->rows));
	}

	// spec: DELETE-002.43
	public function testRefusesAFlagItDoesNotKnow(): void {
		$service = $this->service();
		$user = $this->user();

		$this->assertSame(Reason::BadValue, ReasonOf::call(fn () => $service->restore($user, [['files' => [101], 'flag' => 'maybe']])));
		$this->assertSame(Reason::NotAList, ReasonOf::call(fn () => $service->restore($user, [['files' => [101], 'keep' => [102], 'flag' => 'picked']])));
	}

	// spec: DELETE-006.13
	public function testRefusesAKeepThatIsNoListOfFileIds(): void {
		$this->trashed(101, '/Photos/Trip/IMG_1.CR2');
		$service = $this->service();
		$user = $this->user();

		$this->assertSame(Reason::NotAList, ReasonOf::call(fn () => $service->restore($user, [['files' => [101], 'keep' => []]])));
		$this->assertSame(Reason::NotAList, ReasonOf::call(fn () => $service->restore($user, [['files' => [101]]])));
		$this->assertSame(Reason::NotAList, ReasonOf::call(fn () => $service->restore($user, [['keep' => [102]]])));
		$this->assertSame(Reason::BadFileId, ReasonOf::call(fn () => $service->restore($user, [['files' => [101], 'keep' => ['102']]])));
		$this->assertSame([], $this->trash->restored);
	}

	// spec: DELETE-005.18
	public function testRefusesAMalformedRequestBeforeTouchingAnything(): void {
		$this->trashed(101, '/Photos/Trip/IMG_1.JPG');
		$service = $this->service();
		$user = $this->user();

		$this->assertSame(Reason::TooMany, ReasonOf::call(fn () => $service->restore($user, array_map(static fn (int $id): array => [$id], range(1, 501)))));
		$this->assertSame(Reason::Duplicate, ReasonOf::call(fn () => $service->restore($user, [[101], [101]])));
		$this->assertSame(Reason::NotAList, ReasonOf::call(fn () => $service->restore($user, [101])));
		$this->assertSame(Reason::NotAList, ReasonOf::call(fn () => $service->restore($user, [[]])));
		$this->assertSame(Reason::NotAList, ReasonOf::call(fn () => $service->restore($user, ['a' => [101]])));
		$this->assertSame(Reason::BadFileId, ReasonOf::call(fn () => $service->restore($user, [[0]])));
		$this->assertSame(Reason::BadFileId, ReasonOf::call(fn () => $service->restore($user, [['101']])));
		$this->assertSame([], $this->trash->restored);
	}

	// spec: DELETE-005.18
	public function testExactly500FilesAreAllowed(): void {
		$results = $this->service()->restore($this->user(), array_map(static fn (int $id): array => [$id], range(1, 500)));

		$this->assertCount(500, $results);
	}

	// spec: DELETE-005.18
	public function testAnOffTrashBinRefusesTheRestore(): void {
		$this->trashed(101, '/Photos/Trip/IMG_1.JPG');
		$this->trash->disabled = true;

		$this->expectException(TrashBinDisabledException::class);
		$this->service()->restore($this->user(), [[101]]);
	}

	// spec: DELETE-005.18
	public function testProtectedOriginalsRefuseTheRestore(): void {
		$this->trashed(101, '/Photos/Trip/IMG_1.JPG');
		$this->protectOriginals = 'yes';

		try {
			$this->service()->restore($this->user(), [[101]]);
			$this->fail('The restore ran under protected originals');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->trash->restored);
		}
	}

	private function trashed(int $fileId, string $path, int $deletedAt = 100): void {
		$this->trash->items['alice'][] = new TrashedFile($fileId, $path, $deletedAt, new \stdClass());
	}

	/** @param array<string, File> $kept the JPEGs that stayed, by path */
	private function service(array $kept = []): RestoreService {
		$root = $this->rootWith($kept + [
			'/Photos/Trip' => $this->folder('/Photos/Trip', fileId: 11),
			'/Photos/Trip/TAKEN.JPG' => $this->file(900, '/Photos/Trip/TAKEN.JPG'),
			'/Photos/Locked' => $this->folder('/Photos/Locked', permissions: Constants::PERMISSION_READ, fileId: 12),
		]);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		return new RestoreService($this->trash, new UserPhotos(new UserFolderResolver($root)), $this->flags, $this->originalsGuard(), $time, new NullLogger());
	}

	/**
	 * @param list<list<array{fileId: int, result: RestoreResult}>> $results
	 * @return list<list<array{int, string}>>
	 */
	private static function plain(array $results): array {
		return array_map(static fn (array $picture): array => array_map(static fn (array $file): array => [$file['fileId'], $file['result']->value], $picture), $results);
	}
}
