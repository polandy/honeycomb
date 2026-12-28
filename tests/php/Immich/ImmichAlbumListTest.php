<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\AlbumCursors;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichAlbums;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Tests\FakeHmac;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\Security\ICrypto;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ImmichAlbumListTest extends TestCase {
	use AssertsImmichFailure;
	use FakeImmichServer;

	private const string ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001';
	private const string BEST_OF = 'a1b2c3d4-0000-4000-8000-000000000002';
	private const string COVER = '00000000-0000-4000-8000-000000000007';
	private const string KIDS = 'a1b2c3d4-0000-4000-8000-000000000003';

	private FakeImmichLibrary $library;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->library->albums = [self::KIDS => 'Kids', self::ICELAND => 'Iceland', self::BEST_OF => 'Best of 2024'];
		$this->library->albumDetails = [
			self::ICELAND => ['updatedAt' => '2026-11-20T18:00:00.000Z', 'cover' => self::COVER],
			self::BEST_OF => ['updatedAt' => '2026-10-01T08:00:00.000Z', 'shared' => true, 'owned' => false],
			self::KIDS => ['updatedAt' => '2026-10-01T08:00:00.000Z', 'shared' => true],
		];
		$this->immichRoute('GET /albums', fn (array $options): array => $this->library->album($options));
	}

	// spec: IMMICH-005.1
	public function testTwoPagesHoldTheAlbumsNewestFirstTiesByAlbumId(): void {
		$first = $this->albums()->page($this->connection(), null, 2);
		$this->assertIsString($first['nextCursor']);
		$second = $this->albums()->page($this->connection(), $first['nextCursor'], 2);

		$this->assertSame([
			['albumId' => self::ICELAND, 'name' => 'Iceland', 'shared' => false, 'owned' => true, 'updatedAt' => '2026-11-20T18:00:00.000Z', 'coverAssetId' => self::COVER],
			['albumId' => self::BEST_OF, 'name' => 'Best of 2024', 'shared' => true, 'owned' => false, 'updatedAt' => '2026-10-01T08:00:00.000Z', 'coverAssetId' => null],
		], $first['albums']);
		$this->assertSame([['albumId' => self::KIDS, 'name' => 'Kids', 'shared' => true, 'owned' => true, 'updatedAt' => '2026-10-01T08:00:00.000Z', 'coverAssetId' => null]], $second['albums']);
		$this->assertNull($second['nextCursor']);
	}

	// spec: IMMICH-005.1
	public function testTheSizeDefaultsToFifty(): void {
		$page = $this->albums()->page($this->connection(), null, null);

		$this->assertCount(3, $page['albums']);
		$this->assertNull($page['nextCursor']);
	}

	// spec: IMMICH-005.2
	public function testTheLibraryIsNoEntryAndAConnectionWithoutAlbumsListsNone(): void {
		$this->library->albums = [];

		$this->assertSame(['albums' => [], 'nextCursor' => null], $this->albums()->page($this->connection(), null, 50));
	}

	/** @return array<string, array{mixed}> */
	public static function badSizes(): array {
		return ['zero' => [0], 'over a hundred' => [101], 'text' => ['50'], 'a list' => [[50]]];
	}

	// spec: IMMICH-005.3
	#[DataProvider('badSizes')]
	public function testASizeOutsideOneToAHundredIsABadRequestThatAsksNothing(mixed $size): void {
		$this->assertFailsWith(ImmichError::Request, fn () => $this->albums()->page($this->connection(), null, $size));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-005.3
	public function testACursorOfAnotherConnectionIsABadRequestThatAsksNothing(): void {
		$cursor = $this->albums()->page(new Connection('alice-tablet', 'alice', 'Tablet', 'http://immich-server:2283', '/keys/alice-phone.key', false), null, 1)['nextCursor'];
		$this->assertIsString($cursor);
		$this->immichRequests = [];

		$this->assertFailsWith(ImmichError::Request, fn () => $this->albums()->page($this->connection(), $cursor, 1));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-005.3
	public function testAForgedCursorIsABadRequest(): void {
		$cursor = $this->albums()->page($this->connection(), null, 1)['nextCursor'];
		$this->assertIsString($cursor);

		$this->assertFailsWith(ImmichError::Request, fn () => $this->albums()->page($this->connection(), 'x' . $cursor, 1));
		$this->assertFailsWith(ImmichError::Request, fn () => $this->albums()->page($this->connection(), 42, 1));
	}

	// spec: IMMICH-005.3
	public function testAnotherPayloadUnderASignedCursorsSignatureIsABadRequestThatAsksNothing(): void {
		$cursor = $this->albums()->page($this->connection(), null, 1)['nextCursor'];
		$this->assertIsString($cursor);
		[, $signature] = explode('.', $cursor);
		$forged = rtrim(strtr(base64_encode((string)json_encode(['c' => 'alice-phone', 'u' => 0, 'a' => self::ICELAND])), '+/', '-_'), '=');
		$this->immichRequests = [];

		$this->assertFailsWith(ImmichError::Request, fn () => $this->albums()->page($this->connection(), "$forged.$signature", 1));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-005.20
	public function testAnAlbumDeletedBetweenPagesIsNotListedAndNoneRepeats(): void {
		$cursor = $this->albums()->page($this->connection(), null, 1)['nextCursor'];
		unset($this->library->albums[self::ICELAND], $this->library->albums[self::BEST_OF]);

		$this->assertSame([self::KIDS], array_column($this->albums()->page($this->connection(), $cursor, 1)['albums'], 'albumId'));
	}

	// spec: IMMICH-005.32
	public function testAKeyWithoutTheAlbumScopeNamesIt(): void {
		$this->immichAnswers('GET /albums', 403, ['message' => 'Missing required permission: album.read']);

		$failure = $this->assertFailsWith(ImmichError::Scope, fn () => $this->albums()->page($this->connection(), null, 50));

		$this->assertSame('album.read', $failure->scope);
	}

	// spec: IMMICH-005.38
	public function testAnUnreachableImmichIsUnreachable(): void {
		$this->immichDown('GET /albums');

		$this->assertFailsWith(ImmichError::Unreachable, fn () => $this->albums()->page($this->connection(), null, 50));
	}

	// spec: IMMICH-005.38
	public function testAnAlbumOfAnotherShapeIsAnUnsupportedVersion(): void {
		$this->immichAnswers('GET /albums', 200, [['id' => self::ICELAND, 'albumName' => 'Iceland']]);

		$this->assertFailsWith(ImmichError::Version, fn () => $this->albums()->page($this->connection(), null, 50));
	}

	private function albums(): ImmichAlbums {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		$crypto = $this->createStub(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(static fn (string $message): string => FakeHmac::of($message));
		return new ImmichAlbums(new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock()), new AlbumCursors($crypto));
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
	}
}
