<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The removal of verified copies from Immich: recheck, pair rule, skip rule, never `force` (IMMICH-009). */
final class ImmichRemovalTest extends TestCase {
	use CopiesFromImmich;

	private const string PAIR = '2026/07_Juli/Trip/20260731-101500_Trip_1234';
	private const string SINGLE = '00000000-0000-4000-8000-000000000005';
	private const string OTHER = '00000000-0000-4000-8000-000000000006';

	#[\Override]
	protected function setUp(): void {
		$this->setUpCopy();
		$this->asset(self::RAW, 'DSCF1234.RAF', 'raw bytes of the shot');
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot');
		$this->immichRoute('DELETE /assets', static fn (): array => [204, '', 'application/json']);
	}

	// spec: IMMICH-009.1
	public function testAVerifiedPairRecordsEachMemberWithItsFileSizeChecksumAndEtag(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$raw = $this->copyRecords->rows['alice/alice-phone/' . self::RAW];
		$jpeg = $this->copyRecords->rows['alice/alice-phone/' . self::JPEG];
		$this->assertEquals(new CopyRecord(self::RAW, self::RAW, 2, $this->ids['Photos/' . self::PAIR . '.RAF'], 21, self::checksumOf('raw bytes of the shot'), self::etagOf('raw bytes of the shot'), false), $raw);
		$this->assertEquals(new CopyRecord(self::JPEG, self::RAW, 2, $this->ids['Photos/' . self::PAIR . '.JPG'], 22, self::checksumOf('jpeg bytes of the shot'), self::etagOf('jpeg bytes of the shot'), false), $jpeg);
	}

	// spec: IMMICH-009.1
	public function testAnIdenticalPictureRecordsTheFilesAlreadyThereAndAFailedOneRecordsNothing(): void {
		$this->putFile('Photos/' . self::PAIR . '.JPG', 'jpeg bytes of the shot');
		$this->asset(self::SINGLE, 'IMG.JPG', 'bytes', 99);

		$identical = $this->copyPicture([[self::JPEG, 'JPG']]);
		$failed = $this->copier()->copyPicture($this->alice(), $this->connection(), ['target' => '/Photos', 'picture' => ['folder' => 'x', 'name' => 'img', 'files' => [['assetId' => self::SINGLE, 'extension' => 'JPG']], 'sidecar' => null], 'sidecar' => null, 'conflict' => 'suffix']);

		$this->assertSame(['identical', 'failed'], [$identical['status'], $failed['status']]);
		$this->assertSame([self::JPEG], array_map(static fn (CopyRecord $record): string => $record->assetId, array_values($this->copyRecords->rows)));
		$this->assertSame($this->ids['Photos/' . self::PAIR . '.JPG'], $this->copyRecords->rows['alice/alice-phone/' . self::JPEG]->fileId);
	}

	// spec: IMMICH-009.9, IMMICH-009.11
	public function testOneAskedMemberTakesItsPartnerAlongInOneTrashCallWithoutForce(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);

		$answer = $this->remove([self::JPEG]);

		$this->assertSame(['results' => [['assetId' => self::JPEG, 'state' => 'removed'], ['assetId' => self::RAW, 'state' => 'removed']]], $answer);
		$this->assertSame([['ids' => [self::RAW, self::JPEG], 'force' => false]], $this->trashBodies());
		$this->assertSame(self::NOW, $this->copyRecords->rows['alice/alice-phone/' . self::RAW]->removedAt);
	}

	public function testARemovedPictureCountsNoMoreInImmich(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		$this->decide(self::JPEG, Flag::Picked, false);
		$this->decide(self::OTHER, Flag::Picked, false);

		$this->remove([self::JPEG]);

		$this->assertSame(['alice-phone/' . self::JPEG], array_keys($this->decisions->hidden));
	}

	// spec: IMMICH-009.8, IMMICH-009.9
	public function testAPairWhoseOneCopyChangedSizeAfterTheCopyStaysWholeInImmich(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		$this->bytes['Photos/' . self::PAIR . '.JPG'] = 'edited in Nextcloud';

		$answer = $this->remove([self::RAW, self::JPEG]);

		$this->assertSame(['results' => [['assetId' => self::RAW, 'state' => 'kept', 'reason' => 'changed'], ['assetId' => self::JPEG, 'state' => 'kept', 'reason' => 'changed']]], $answer);
		$this->assertSame([], $this->trashBodies());
		$this->assertSame([], $this->copyRecords->marked);
	}

	// spec: IMMICH-009.8
	public function testAFileOfTheSameSizeWithAnotherEtagAndAnotherSha1Changed(): void {
		$this->copyPicture([[self::JPEG, 'JPG']]);
		$this->bytes['Photos/' . self::PAIR . '.JPG'] = 'JPEG bytes of the shot';

		$this->assertSame([['assetId' => self::JPEG, 'state' => 'kept', 'reason' => 'changed']], $this->remove([self::JPEG])['results']);
		$this->assertSame([], $this->trashBodies());
	}

	// spec: IMMICH-009.8
	public function testANewEtagOverTheRecordedSha1Passes(): void {
		$this->copyPicture([[self::JPEG, 'JPG']]);
		$this->etags['Photos/' . self::PAIR . '.JPG'] = 'touched';

		$this->assertSame([['assetId' => self::JPEG, 'state' => 'removed']], $this->remove([self::JPEG])['results']);
		$this->assertSame([['ids' => [self::JPEG], 'force' => false]], $this->trashBodies());
	}

	// spec: IMMICH-009.8
	public function testACopyGoneFromNextcloudStaysInImmichAsMissing(): void {
		$this->copyPicture([[self::JPEG, 'JPG']]);
		unset($this->bytes['Photos/' . self::PAIR . '.JPG'], $this->ids['Photos/' . self::PAIR . '.JPG']);

		$this->assertSame([['assetId' => self::JPEG, 'state' => 'kept', 'reason' => 'missing']], $this->remove([self::JPEG])['results']);
		$this->assertSame([], $this->trashBodies());
	}

	// spec: IMMICH-009.10, IMMICH-009.9
	public function testAnAssetWithoutARecordAndAPairMissingAMemberRecordAreNeverSent(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		unset($this->copyRecords->rows['alice/alice-phone/' . self::JPEG]);

		$answer = $this->remove([self::SINGLE, self::RAW]);

		$this->assertSame(['results' => [['assetId' => self::SINGLE, 'state' => 'kept', 'reason' => 'notCopied'], ['assetId' => self::RAW, 'state' => 'kept', 'reason' => 'notCopied']]], $answer);
		$this->assertSame([], $this->trashBodies());
	}

	// spec: IMMICH-009.11
	public function testALivePhotoSendsItsStillOnlyAndMarksBoth(): void {
		$this->asset(self::MOTION, 'PXL.MP4', 'motion bytes', type: 'VIDEO');
		$this->asset(self::STILL, 'PXL.JPG', 'still bytes', motion: self::MOTION);
		$this->copyPicture([[self::STILL, 'JPG'], [self::MOTION, 'MP4']]);

		$answer = $this->remove([self::STILL]);

		$this->assertSame(['results' => [['assetId' => self::STILL, 'state' => 'removed'], ['assetId' => self::MOTION, 'state' => 'removed']]], $answer);
		$this->assertSame([['ids' => [self::STILL], 'force' => false]], $this->trashBodies());
		$this->assertTrue($this->copyRecords->rows['alice/alice-phone/' . self::MOTION]->motion);
	}

	// spec: IMMICH-009.21
	public function testALivePhotoCopiedWithoutItsMotionPartStaysInImmich(): void {
		$this->asset(self::MOTION, 'PXL.MP4', 'motion bytes', type: 'VIDEO');
		$this->asset(self::STILL, 'PXL.JPG', 'still bytes', motion: self::MOTION);
		$this->assertSame('verified', $this->copyPicture([[self::STILL, 'JPG']])['status']);

		$answer = $this->remove([self::STILL]);

		$this->assertSame(['results' => [['assetId' => self::STILL, 'state' => 'kept', 'reason' => 'notCopied']]], $answer);
		$this->assertSame([], $this->trashBodies());
		$this->assertSame([], $this->copyRecords->marked);
	}

	// spec: IMMICH-009.21
	public function testCopyingTheMotionPartLaterLetsTheLivePhotoLeave(): void {
		$this->asset(self::MOTION, 'PXL.MP4', 'motion bytes', type: 'VIDEO');
		$this->asset(self::STILL, 'PXL.JPG', 'still bytes', motion: self::MOTION);
		$this->copyPicture([[self::STILL, 'JPG']]);
		$this->copyPicture([[self::STILL, 'JPG'], [self::MOTION, 'MP4']]);

		$this->assertSame([['assetId' => self::STILL, 'state' => 'removed'], ['assetId' => self::MOTION, 'state' => 'removed']], $this->remove([self::STILL])['results']);
		$this->assertSame([['ids' => [self::STILL], 'force' => false]], $this->trashBodies());
	}

	// spec: IMMICH-009.12
	public function testATrashCallImmichDoesNotAnswerKeepsTheWholeBlockAndMarksNothing(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		$this->immichDown('DELETE /assets');

		$answer = $this->remove([self::RAW]);

		$this->assertSame(['results' => [['assetId' => self::RAW, 'state' => 'kept', 'reason' => 'noAnswer'], ['assetId' => self::JPEG, 'state' => 'kept', 'reason' => 'noAnswer']]], $answer);
		$this->assertSame([], $this->copyRecords->marked);
		$this->assertNull($this->copyRecords->rows['alice/alice-phone/' . self::RAW]->removedAt);
	}

	// spec: IMMICH-009.12
	public function testAnUnknownAssetHalfwayThroughABlockRepeatsTheCallPerPicture(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		$this->asset(self::SINGLE, 'IMG.JPG', 'single bytes');
		$this->copier()->copyPicture($this->alice(), $this->connection(), ['target' => '/Photos', 'picture' => ['folder' => 'x', 'name' => 'img', 'files' => [['assetId' => self::SINGLE, 'extension' => 'JPG']], 'sidecar' => null], 'sidecar' => null, 'conflict' => 'suffix']);
		// Immich trashed the single meanwhile, so a call naming it answers 400.
		$this->immichRoute('DELETE /assets', static function (array $options): array {
			return str_contains((string)$options['body'], self::SINGLE) ? [400, '{"message":"Not found"}', 'application/json'] : [204, '', 'application/json'];
		});

		$answer = $this->remove([self::RAW, self::SINGLE]);

		$this->assertSame(['results' => [['assetId' => self::RAW, 'state' => 'removed'], ['assetId' => self::SINGLE, 'state' => 'kept', 'reason' => 'gone'], ['assetId' => self::JPEG, 'state' => 'removed']]], $answer);
		$this->assertSame([['ids' => [self::RAW, self::JPEG, self::SINGLE], 'force' => false], ['ids' => [self::RAW, self::JPEG], 'force' => false], ['ids' => [self::SINGLE], 'force' => false]], $this->trashBodies());
		$this->assertSame([[self::RAW, self::JPEG]], $this->copyRecords->marked);
	}

	// spec: IMMICH-009.8, IMMICH-009.9
	public function testAnOldRecordOfALivePhotoWithoutItsMotionPartKeepsItInImmich(): void {
		$this->copyLivePhotoAsAnOlderVersionDid();
		$this->copySingle();

		$answer = $this->remove([self::STILL, self::SINGLE]);

		$this->assertSame(['results' => [['assetId' => self::STILL, 'state' => 'kept', 'reason' => 'notCopied'], ['assetId' => self::SINGLE, 'state' => 'removed']]], $answer);
		$this->assertSame([['ids' => [self::SINGLE], 'force' => false]], $this->trashBodies());
		$this->assertSame([[self::SINGLE]], $this->copyRecords->marked);
		// Trashed and archived stills are seen too.
		/** @var array{filter: mixed} $asked */
		$asked = $this->lastImmichBody('POST /search/metadata');
		$this->assertSame(['or' => [['id' => ['eq' => self::STILL]], ['id' => ['eq' => self::SINGLE]]]], $asked['filter']);
	}

	// spec: IMMICH-009.8
	public function testAStillImmichNoLongerShowsIsKeptAsGoneWithoutATrashCall(): void {
		$this->copySingle();
		unset($this->assets[self::SINGLE]);

		$this->assertSame([['assetId' => self::SINGLE, 'state' => 'kept', 'reason' => 'gone']], $this->remove([self::SINGLE])['results']);
		$this->assertSame([], $this->trashBodies());
		$this->assertSame([], $this->copyRecords->marked);
	}

	/** @return array<string, array{int, string}> */
	public static function refusedSearches(): array {
		return [
			'server error' => [500, 'noAnswer'],
			'an answer that does not fit' => [200, 'failed'],
			// The delete scope's words would mislead for a refused read.
			'no scope' => [403, 'failed'],
		];
	}

	// spec: IMMICH-009.12
	#[DataProvider('refusedSearches')]
	public function testAMotionPartQuestionImmichRefusesKeepsThePictures(int $status, string $reason): void {
		$this->copySingle();
		$this->immichRoute('POST /search/metadata', static fn (): array => [$status, '{}', 'application/json']);

		$this->assertSame([['assetId' => self::SINGLE, 'state' => 'kept', 'reason' => $reason]], $this->remove([self::SINGLE])['results']);
		$this->assertSame([], $this->trashBodies());
		$this->assertSame([], $this->copyRecords->marked);
	}

	// spec: IMMICH-009.13
	public function testAPictureAlreadyRemovedAnswersRemovedWithoutACall(): void {
		$this->copyPicture([[self::JPEG, 'JPG']]);
		$this->remove([self::JPEG]);

		$answer = $this->remove([self::JPEG]);

		$this->assertSame([['assetId' => self::JPEG, 'state' => 'removed']], $answer['results']);
		$this->assertCount(1, $this->trashBodies());
	}

	// spec: IMMICH-009.16
	public function testProtectOriginalsRefusesBeforeAnyCallToImmich(): void {
		$this->copyPicture([[self::JPEG, 'JPG']]);
		$this->protect = true;

		try {
			$this->remove([self::JPEG]);
			$this->fail('The removal went through while the originals are protected');
		} catch (OriginalsProtectedException $refused) {
			$this->assertSame('The admin protects the originals', $refused->getMessage());
		}
		$this->assertSame([], $this->trashBodies());
		$this->assertNull($this->copyRecords->rows['alice/alice-phone/' . self::JPEG]->removedAt);
	}

	/** @return array<string, array{mixed, Reason}> */
	public static function malformed(): array {
		return [
			'no list' => [null, Reason::NotAList],
			'empty' => [[], Reason::NotAList],
			'too many' => [array_map(static fn (int $n): string => sprintf('00000000-0000-4000-8000-%012d', $n), range(1, 101)), Reason::TooMany],
			'not an id' => [['../etc'], Reason::BadValue],
			'duplicate' => [[self::OTHER, self::OTHER], Reason::Duplicate],
		];
	}

	// spec: IMMICH-009.19
	#[DataProvider('malformed')]
	public function testAMalformedRequestIsRefusedWithoutACallToImmich(mixed $ids, Reason $reason): void {
		try {
			$this->remover()->remove($this->alice(), $this->connection(), $ids);
			$this->fail('A malformed removal was taken');
		} catch (InvalidRequestException $refused) {
			$this->assertSame($reason, $refused->reason);
		}
		$this->assertSame([], $this->trashBodies());
	}

	// spec: IMMICH-008.29
	public function testAMemberThatAwaitsItsSidecarKeepsThePictureWhicheverRecordComesFirst(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		foreach ([self::RAW, self::JPEG] as $awaiting) {
			$rows = $this->copyRecords->rows;
			$row = $rows['alice/alice-phone/' . $awaiting];
			$this->copyRecords->rows['alice/alice-phone/' . $awaiting] = new CopyRecord($row->assetId, $row->pictureId, CopyRecord::AWAITS_SIDECAR, $row->fileId, $row->size, $row->checksum, $row->etag, false);

			$this->assertSame(['results' => array_map(static fn (string $id): array => ['assetId' => $id, 'state' => 'kept', 'reason' => 'notCopied'], [self::RAW, self::JPEG])], $this->remove([self::RAW, self::JPEG]));
			$this->copyRecords->rows = $rows;
		}
		$this->assertSame([], $this->trashBodies());
	}

	private function copySingle(): void {
		$this->asset(self::SINGLE, 'IMG.JPG', 'single bytes');
		$this->copier()->copyPicture($this->alice(), $this->connection(), ['target' => '/Photos', 'picture' => ['folder' => 'x', 'name' => 'img', 'files' => [['assetId' => self::SINGLE, 'extension' => 'JPG']], 'sidecar' => null], 'sidecar' => null, 'conflict' => 'suffix']);
	}

	/** A record as written before a left-out motion part was counted: one member, the still. */
	private function copyLivePhotoAsAnOlderVersionDid(): void {
		$this->asset(self::MOTION, 'PXL.MP4', 'motion bytes', type: 'VIDEO');
		$this->asset(self::STILL, 'PXL.JPG', 'still bytes', motion: self::MOTION);
		$this->copyPicture([[self::STILL, 'JPG']]);
		$row = $this->copyRecords->rows['alice/alice-phone/' . self::STILL];
		$this->copyRecords->rows['alice/alice-phone/' . self::STILL] = new CopyRecord($row->assetId, $row->pictureId, 1, $row->fileId, $row->size, $row->checksum, $row->etag, false);
	}

	/**
	 * @param list<string> $ids
	 * @return array<string, mixed>
	 */
	private function remove(array $ids): array {
		return $this->remover()->remove($this->alice(), $this->connection(), $ids);
	}

	/** @return list<mixed> the body of every trash request, in order */
	private function trashBodies(): array {
		return array_values(array_map(
			static fn (array $request): mixed => json_decode((string)($request['options']['body'] ?? 'null'), true, 512, JSON_THROW_ON_ERROR),
			array_filter($this->immichRequests, static fn (array $request): bool => $request['method'] === 'DELETE'),
		));
	}
}
