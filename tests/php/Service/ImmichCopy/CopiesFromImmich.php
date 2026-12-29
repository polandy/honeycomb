<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Service\ImmichCopy\FollowingSidecar;
use OCA\Honeycomb\Service\ImmichCopy\ImmichCopy;
use OCA\Honeycomb\Service\ImmichCopy\ImmichCopyCheck;
use OCA\Honeycomb\Service\ImmichCopy\ImmichCopyFacts;
use OCA\Honeycomb\Service\ImmichCopy\ImmichRemoval;
use OCA\Honeycomb\Service\ImmichCopy\ImmichRestore;
use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Immich\FakeImmichDecisionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichServer;
use OCA\Honeycomb\Tests\Immich\FakeLocalFiles;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeCopyRecordStore;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use OCA\Honeycomb\Tests\Service\ReadsFolderContents;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IAppConfig;
use OCP\IUser;
use OCP\Security\ISecureRandom;

/** A copy from Alice's phone connection out of a fake Immich into her in-memory files. */
trait CopiesFromImmich {
	use RecordsAudit;
	use FakeImmichServer;
	use FakeCopyTree;
	use ReadsFolderContents;
	use SpacesTrashNames;

	private const string RAW = '00000000-0000-4000-8000-000000000001';
	private const string JPEG = '00000000-0000-4000-8000-000000000002';
	private const string STILL = '00000000-0000-4000-8000-000000000003';
	private const string MOTION = '00000000-0000-4000-8000-000000000004';
	private const int NOW = 1_796_000_000;

	/** @var array<string, array<string, mixed>> asset id → what Immich's search answers for it */
	private array $assets = [];
	private FakeImmichDecisionStore $decisions;
	private FakeFlagStore $flagRows;
	private FakeCopyRecordStore $copyRecords;
	/** Whether the admin's `protect_originals` is on. */
	private bool $protect = false;
	private ?FakeLocks $copyLocks = null;
	private int $tokens = 0;

	private function setUpCopy(): void {
		$this->decisions = new FakeImmichDecisionStore();
		$this->flagRows = new FakeFlagStore();
		$this->copyRecords = new FakeCopyRecordStore();
		$this->immichRoute('POST /search/metadata', function (array $options): array {
			/** @var array{filter: array{or: list<array{id: array{eq: string}}>}} $body */
			$body = json_decode((string)$options['body'], true, 512, JSON_THROW_ON_ERROR);
			$asked = array_map(static fn (array $branch): string => $branch['id']['eq'], $body['filter']['or']);
			$items = array_values(array_filter($this->assets, static fn (array $asset): bool => in_array($asset['id'], $asked, true)));
			return [200, json_encode(['assets' => ['items' => $items, 'nextCursor' => null]], JSON_THROW_ON_ERROR), 'application/json'];
		});
	}

	/** An asset in Immich with its original's bytes; Immich may say another size or checksum than the bytes have. */
	private function asset(string $id, string $name, string $bytes, ?int $size = null, ?string $checksum = null, string $type = 'IMAGE', ?string $motion = null): void {
		$this->assets[$id] = [
			'id' => $id,
			'type' => $type,
			'originalFileName' => $name,
			'checksum' => $checksum ?? self::checksumOf($bytes),
			'localDateTime' => '2026-07-31T10:15:00.000Z',
			'fileCreatedAt' => '2026-07-31T08:15:00.000Z',
			'livePhotoVideoId' => $motion,
			'exifInfo' => ['fileSizeInByte' => $size ?? strlen($bytes), 'make' => 'FUJIFILM', 'model' => 'X-T5'],
		];
		$this->immichRoute("GET /assets/$id/original", static fn (): array => [200, self::stream($bytes), 'application/octet-stream']);
	}

	/** @return resource */
	private static function stream(string $bytes) {
		return MemoryStream::of($bytes);
	}

	/**
	 * Immich's checksum of the bytes: their SHA-1, base64.
	 * @psalm-suppress WeakHash Immich's checksum is the SHA-1 of the original.
	 */
	private static function checksumOf(string $bytes): string {
		return base64_encode(hash('sha1', $bytes, true));
	}

	private function decide(string $assetId, Flag $flag, bool $keepRaw): void {
		$this->decisions->decide('alice', 'alice-phone', new AssetDecision($assetId, 4, null, $flag, $keepRaw, 1_795_000_000, null, AssetKind::Photo, '2026-11-21T20:33:35.789Z'));
	}

	private function client(): ImmichClient {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		return new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock());
	}

	private function copier(): ImmichCopy {
		$client = $this->client();
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		return new ImmichCopy($client, new ImmichCopyFacts($client, new ImmichSearchFilter()), $this->decisions, $this->flagRows, $this->copyRecords, $this->copyFolders(), $time, $this->trashSpacing(), $this->fileAudit(), new FakeLogger(), $this->copyNames(), $this->tokens(), $this->folderContents(), new FollowingSidecar($this->decisions, $this->flagRows, new FakeLogger()));
	}

	/** The lock on names all of the test's requests share. */
	private function copyNames(): NameLock {
		return new NameLock($this->copyLocks ??= new FakeLocks(), new LockWait(new FakeClock()), new FakeLogger());
	}

	/** Tokens `token001`, `token002`, …, one per request. */
	private function tokens(): ISecureRandom {
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => sprintf('token%03d', ++$this->tokens));
		return $random;
	}

	private function remover(): ImmichRemoval {
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $app, string $key, string $default = ''): string => $key === OriginalsGuard::KEY ? ($this->protect ? OriginalsGuard::ON : OriginalsGuard::OFF) : $default);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		return new ImmichRemoval($this->client(), $this->facts(), $this->copyRecords, $this->decisions, $this->copyFolders(), new OriginalsGuard($config, new FakeLogger()), $time, new FakeLogger());
	}

	private function restorer(): ImmichRestore {
		return new ImmichRestore($this->client(), $this->copyRecords, $this->decisions, new FakeLogger());
	}

	private function checker(): ImmichCopyCheck {
		return new ImmichCopyCheck($this->copyFolders(), $this->copyRecords);
	}

	private function facts(): ImmichCopyFacts {
		return new ImmichCopyFacts($this->client(), new ImmichSearchFilter());
	}

	private function alice(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
	}

	/**
	 * Copies the picture of the members, as `[assetId, extension]`, named `$name` into `Photos/2026/07_Juli/Trip`.
	 * @param list<array{0: string, 1: string}> $members
	 * @return array<string, mixed>
	 */
	private function copyPicture(array $members, string $conflict = 'suffix', ?string $sidecar = null, string $name = '20260731-101500_Trip_1234'): array {
		return $this->copier()->copyPicture($this->alice(), $this->connection(), [
			'target' => '/Photos',
			'picture' => [
				'folder' => '2026/07_Juli/Trip',
				'name' => $name,
				'files' => array_map(static fn (array $member): array => ['assetId' => $member[0], 'extension' => $member[1]], $members),
				'sidecar' => $sidecar === null ? null : $members[0][1] . '.xmp',
			],
			'sidecar' => $sidecar === null ? null : base64_encode($sidecar),
			'conflict' => $conflict,
		]);
	}
}
