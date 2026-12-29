<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Pictures the removal moved to Immich's trash, taken back out (IMMICH-009.22). */
final class ImmichRestoreTest extends TestCase {
	use CopiesFromImmich;

	private const string SINGLE = '00000000-0000-4000-8000-000000000005';
	private const string RESTORE = 'POST /trash/restore/assets';

	#[\Override]
	protected function setUp(): void {
		$this->setUpCopy();
		$this->asset(self::RAW, 'DSCF1234.RAF', 'raw bytes of the shot');
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot');
		$this->immichRoute('DELETE /assets', static fn (): array => [204, '', 'application/json']);
		$this->immichRoute(self::RESTORE, static fn (): array => [200, '{"count":1}', 'application/json']);
	}

	// spec: IMMICH-009.22
	public function testOneAskedMemberTakesItsPartnerBackInOneCallAndThePictureCanLeaveAgain(): void {
		$this->removePair();

		$answer = $this->restorer()->restore($this->connection(), [self::JPEG]);

		$this->assertSame(['results' => [['assetId' => self::JPEG, 'state' => 'restored']]], $answer);
		$this->assertSame([[self::RAW, self::JPEG]], $this->restoredIds());
		$this->assertSame([null, null], array_map(static fn ($row): ?int => $row->removedAt, array_values($this->copyRecords->rows)));
		$this->assertSame([], $this->decisions->hidden, 'the photos count again');
		$this->remover()->remove($this->alice(), $this->connection(), [self::RAW]);
		$this->assertCount(2, array_filter($this->immichRequests, static fn (array $request): bool => $request['method'] === 'DELETE'));
	}

	// spec: IMMICH-009.22
	public function testALivePhotoNamesItsStillOnlyAndBothRecordsAreBack(): void {
		$this->asset(self::MOTION, 'PXL.MP4', 'motion bytes', type: 'VIDEO');
		$this->asset(self::STILL, 'PXL.JPG', 'still bytes', motion: self::MOTION);
		$this->copyPicture([[self::STILL, 'JPG'], [self::MOTION, 'MP4']]);
		$this->remover()->remove($this->alice(), $this->connection(), [self::STILL]);

		$this->restorer()->restore($this->connection(), [self::STILL, self::MOTION]);

		$this->assertSame([[self::STILL]], $this->restoredIds());
		$this->assertSame([null, null], array_map(static fn ($row): ?int => $row->removedAt, array_values($this->copyRecords->rows)));
	}

	// spec: IMMICH-009.22
	public function testOnlyWhatHoneycombRemovedIsSentToImmich(): void {
		$this->copyPicture([[self::JPEG, 'JPG']]);

		$answer = $this->restorer()->restore($this->connection(), [self::RAW, self::JPEG]);

		$this->assertSame(['results' => [['assetId' => self::RAW, 'state' => 'removed', 'reason' => 'notCopied'], ['assetId' => self::JPEG, 'state' => 'restored']]], $answer);
		$this->assertSame([], $this->restoredIds());
	}

	/** @return array<string, array{int, string}> Immich's status and the reason it leaves */
	public static function refusals(): array {
		return ['no longer in the trash' => [400, 'gone'], 'no scope' => [403, 'scope'], 'server error' => [500, 'noAnswer']];
	}

	// spec: IMMICH-009.23
	#[DataProvider('refusals')]
	public function testACallImmichRefusesLeavesThePictureMarkedRemovedWithItsReason(int $status, string $reason): void {
		$this->removePair();
		$this->immichRoute(self::RESTORE, static fn (): array => [$status, '{"message":"no"}', 'application/json']);

		$answer = $this->restorer()->restore($this->connection(), [self::RAW]);

		$this->assertSame(['results' => [['assetId' => self::RAW, 'state' => 'removed', 'reason' => $reason]]], $answer);
		$this->assertSame([self::NOW, self::NOW], array_map(static fn ($row): ?int => $row->removedAt, array_values($this->copyRecords->rows)));
	}

	// spec: IMMICH-009.23
	public function testAnUnknownAssetRepeatsTheCallPerPictureSoTheOthersComeBack(): void {
		$this->asset(self::SINGLE, 'IMG.JPG', 'single bytes');
		foreach ([self::JPEG, self::SINGLE] as $index => $id) {
			$this->copier()->copyPicture($this->alice(), $this->connection(), ['target' => '/Photos', 'picture' => ['folder' => 'x', 'name' => "img$index", 'files' => [['assetId' => $id, 'extension' => 'JPG']], 'sidecar' => null], 'sidecar' => null, 'conflict' => 'suffix']);
		}
		$this->remover()->remove($this->alice(), $this->connection(), [self::JPEG, self::SINGLE]);
		$this->immichRoute(self::RESTORE, static fn (array $options): array => str_contains((string)$options['body'], self::SINGLE) ? [400, '{"message":"Not found"}', 'application/json'] : [200, '{"count":1}', 'application/json']);

		$answer = $this->restorer()->restore($this->connection(), [self::JPEG, self::SINGLE]);

		$this->assertSame(['results' => [['assetId' => self::JPEG, 'state' => 'restored'], ['assetId' => self::SINGLE, 'state' => 'removed', 'reason' => 'gone']]], $answer);
		$this->assertCount(3, $this->restoredIds());
	}

	// spec: IMMICH-009.19
	public function testAMalformedRequestIsRefusedWithoutACallToImmich(): void {
		try {
			$this->restorer()->restore($this->connection(), [self::JPEG, self::JPEG]);
			$this->fail('A malformed restore was taken');
		} catch (InvalidRequestException $refused) {
			$this->assertSame(Reason::Duplicate, $refused->reason);
		}
		$this->assertSame([], $this->restoredIds());
	}

	private function removePair(): void {
		$this->copyPicture([[self::RAW, 'RAF'], [self::JPEG, 'JPG']]);
		$this->remover()->remove($this->alice(), $this->connection(), [self::RAW]);
	}

	/** @return list<list<string>> the sorted ids of every restore request, in order */
	private function restoredIds(): array {
		$asked = [];
		foreach ($this->immichRequests as $request) {
			if (str_ends_with($request['url'], '/trash/restore/assets')) {
				/** @var array{ids: list<string>} $body */
				$body = json_decode((string)$request['options']['body'], true, 512, JSON_THROW_ON_ERROR);
				sort($body['ids']);
				$asked[] = $body['ids'];
			}
		}
		return $asked;
	}
}
