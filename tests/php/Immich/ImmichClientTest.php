<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Tests\Service\FakeClock;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ImmichClientTest extends TestCase {
	use AssertsImmichFailure;
	use FakeImmichServer;

	private const string KEY = 'k3y-Of-Alice';
	private const string KEY_FILE = '/run/secrets/honeycomb/alice-phone.key';
	private const string ASSET = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	private const int LIMIT = 10 * 1024 * 1024;

	private FakeLocalFiles $files;
	private FakeLogger $logger;
	private FakeClock $clock;

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLocalFiles();
		$this->files->files[self::KEY_FILE] = '  ' . self::KEY . "\n";
		$this->logger = new FakeLogger();
		$this->clock = new FakeClock();
		$this->immichAnswers('POST /search/metadata', 200, ['albums' => [], 'assets' => ['count' => 0, 'facets' => [], 'items' => [], 'nextCursor' => null, 'nextPage' => null, 'total' => 0]]);
	}

	// spec: IMMICH-001.6
	public function testTheTrimmedKeyGoesInTheApiKeyHeaderOnly(): void {
		$this->client()->search($this->connection(), ['size' => 1]);

		$request = $this->immichRequests[0];
		$this->assertSame('http://immich-server:2283/api/search/metadata', $request['url']);
		/** @var array<string, string> $headers */
		$headers = $request['options']['headers'];
		$this->assertSame(self::KEY, $headers['x-api-key']);
		$this->assertStringNotContainsString(self::KEY, json_encode([$request['url'], $request['options']['body'] ?? null], JSON_THROW_ON_ERROR));
		$this->assertSame(['size' => 1], $this->lastImmichBody('POST /search/metadata'));
	}

	// spec: IMMICH-001.6
	public function testNoFailureCarriesTheKeyIntoAMessageOrALogLine(): void {
		$messages = [];
		foreach ([function (): void {
			$this->immichDown('POST /search/metadata');
		}, function (): void {
			$this->immichAnswers('POST /search/metadata', 401);
		}, function (): void {
			$this->immichAnswers('POST /search/metadata', 500);
		}, function (): void {
			$this->immichAnswers('POST /search/metadata', 200, ['x' => self::KEY]);
		}] as $setUp) {
			$setUp();
			try {
				$this->client()->search($this->connection(), []);
			} catch (ImmichException $failure) {
				$messages[] = $failure->getMessage();
			}
		}

		$this->assertCount(4, $messages);
		$this->assertStringNotContainsString(self::KEY, json_encode([$messages, $this->logger->lines], JSON_THROW_ON_ERROR));
	}

	// spec: IMMICH-001.6
	public function testItFollowsNoRedirectSoTheKeyStaysWithTheConnection(): void {
		$this->client()->search($this->connection(), []);

		$this->assertFalse($this->immichRequests[0]['options']['allow_redirects']);
	}

	public function testItCallsImmichWithShortTimeoutsAndAllowsALocalAddress(): void {
		$this->client()->search($this->connection(), []);

		$options = $this->immichRequests[0]['options'];
		$this->assertSame(5, $options['connect_timeout']);
		$this->assertSame(30, $options['timeout']);
		$this->assertFalse($options['http_errors']);
		$this->assertSame(['allow_local_address' => true], $options['nextcloud']);
	}

	public function testTheVersionNeedsNoKey(): void {
		unset($this->files->files[self::KEY_FILE]);
		$this->immichAnswers('GET /server/version', 200, ['major' => 3, 'minor' => 4, 'patch' => 2, 'prerelease' => null, 'featureLevel' => 0]);

		$this->assertSame(['major' => 3, 'minor' => 4, 'patch' => 2], $this->client()->version($this->connection()));
		$this->assertSame([], $this->files->reads);
		$this->assertArrayNotHasKey('x-api-key', (array)($this->immichRequests[0]['options']['headers'] ?? []));
	}

	/** @return array<string, array{?string}> */
	public static function badKeyFiles(): array {
		return ['missing' => [null], 'empty' => [''], 'only whitespace' => [" \n"]];
	}

	// spec: IMMICH-001.7
	#[DataProvider('badKeyFiles')]
	public function testABadKeyFileIsTheKeyStateLoggedWithTheConnectionButNotItsPath(?string $content): void {
		if ($content === null) {
			unset($this->files->files[self::KEY_FILE]);
		} else {
			$this->files->files[self::KEY_FILE] = $content;
		}

		$this->assertFailsWith(ImmichError::Key, fn () => $this->client()->search($this->connection(), []));
		$this->assertSame([], $this->immichRequests);
		$this->assertCount(1, $this->logger->lines);
		$this->assertStringContainsString('alice-phone', $this->logger->lines[0]['line']);
		$this->assertStringNotContainsString(self::KEY_FILE, $this->logger->lines[0]['line']);
	}

	/** @return array<string, array{\Closure(self): void, ImmichError}> */
	public static function failedAnswers(): array {
		return [
			'no answer in time' => [static fn (self $test) => $test->immichDown('POST /search/metadata'), ImmichError::Unreachable],
			'a server error' => [static fn (self $test) => $test->immichAnswers('POST /search/metadata', 500), ImmichError::Unreachable],
			'the key refused' => [static fn (self $test) => $test->immichAnswers('POST /search/metadata', 401), ImmichError::Refused],
			'a bad request' => [static fn (self $test) => $test->immichAnswers('POST /search/metadata', 400, ['message' => 'filter.foo should not exist']), ImmichError::Version],
			'a redirect' => [static fn (self $test) => $test->immichAnswers('POST /search/metadata', 302), ImmichError::Version],
			'another 4xx' => [static fn (self $test) => $test->immichAnswers('POST /search/metadata', 418), ImmichError::Version],
			'a body not in the schema' => [static fn (self $test) => $test->immichAnswers('POST /search/metadata', 200, ['assets' => ['items' => 'none']]), ImmichError::Version],
			'a cursor not a string' => [static fn (self $test) => $test->immichAnswers('POST /search/metadata', 200, ['assets' => ['items' => [], 'nextCursor' => 7]]), ImmichError::Version],
			'a body not JSON' => [static fn (self $test) => $test->immichRoute('POST /search/metadata', static fn (): array => [200, '<html>', 'text/html']), ImmichError::Version],
		];
	}

	// spec: IMMICH-001.8, IMMICH-001.16
	/** @param \Closure(self): void $answer */
	#[DataProvider('failedAnswers')]
	public function testEveryCallMapsImmichsAnswerToOneState(\Closure $answer, ImmichError $error): void {
		$answer($this);

		$this->assertFailsWith($error, fn () => $this->client()->search($this->connection(), []));
		$this->assertNotSame([], $this->logger->lines);
	}

	/** @return array<string, array{string, \Closure(ImmichClient, Connection): mixed, string}> */
	public static function scopedCalls(): array {
		return [
			'the listing' => ['POST /search/metadata', static fn (ImmichClient $client, Connection $connection) => $client->search($connection, []), 'asset.read'],
			'the number' => ['POST /search/statistics', static fn (ImmichClient $client, Connection $connection) => $client->statistics($connection, []), 'asset.statistics'],
			'the account' => ['GET /users/me', static fn (ImmichClient $client, Connection $connection) => $client->account($connection), 'user.read'],
			'a preview' => ['GET /assets/' . self::ASSET . '/thumbnail', static fn (ImmichClient $client, Connection $connection) => $client->thumbnail($connection, self::ASSET, 'thumbnail'), 'asset.view'],
		];
	}

	// spec: IMMICH-001.9
	/** @param \Closure(ImmichClient, Connection): mixed $call */
	#[DataProvider('scopedCalls')]
	public function testAForbiddenCallNamesTheScopeItNeeded(string $route, \Closure $call, string $scope): void {
		$this->immichAnswers($route, 403, ['message' => 'Missing required permission: ' . $scope]);

		$failure = $this->assertFailsWith(ImmichError::Scope, fn (): mixed => $call($this->client(), $this->connection()));
		$this->assertSame($scope, $failure->scope);
		$this->assertCount(1, $this->immichRequests);
	}

	public function testTheAccountAndTheNumberOfUploadsAreRead(): void {
		$this->immichAnswers('GET /users/me', 200, ['id' => 'u', 'name' => 'Alice', 'email' => 'a@example.org']);
		$this->immichAnswers('POST /search/statistics', 200, ['total' => 3660]);

		$this->assertSame(['id' => 'u', 'name' => 'Alice'], $this->client()->account($this->connection()));
		$this->assertSame(3660, $this->client()->statistics($this->connection(), ['type' => ['eq' => 'IMAGE']]));
		$this->assertSame(['filter' => ['type' => ['eq' => 'IMAGE']]], $this->lastImmichBody('POST /search/statistics'));
	}

	public function testAPreviewAnswersImmichsBytesAndContentType(): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (array $options): array => [200, 'webp of ' . json_encode($options['query'] ?? null, JSON_THROW_ON_ERROR), 'image/webp']);

		$image = $this->client()->thumbnail($this->connection(), self::ASSET, 'preview');

		$this->assertSame(['body' => 'webp of {"size":"preview"}', 'type' => 'image/webp'], $image);
	}

	/** @return array<string, array{string, string}> */
	public static function proxiedTypes(): array {
		return ['jpeg' => ['image/jpeg', 'image/jpeg'], 'png in capitals' => ['IMAGE/PNG', 'image/png'], 'avif with a parameter' => ['image/avif; q=1', 'image/avif'], 'gif' => ['image/gif', 'image/gif'], 'webp' => ['image/webp', 'image/webp']];
	}

	// spec: IMMICH-002.41
	#[DataProvider('proxiedTypes')]
	public function testAnAllowedRasterTypeIsPassedOnBare(string $sent, string $passed): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, 'bytes', $sent]);

		$this->assertSame(['body' => 'bytes', 'type' => $passed], $this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail'));
	}

	/** @return array<string, array{string}> */
	public static function refusedTypes(): array {
		return ['svg' => ['image/svg+xml'], 'html' => ['text/html'], 'none' => [''], 'a lookalike' => ['image/jpegx']];
	}

	// spec: IMMICH-002.41
	#[DataProvider('refusedTypes')]
	public function testAnotherTypeIsNotPassedOn(string $type): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, '<svg/>', $type]);

		$this->assertFailsWith(ImmichError::Version, fn () => $this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail'));
	}

	// spec: IMMICH-002.41
	public function testABodyOverTenMegabytesIsNotPassedOnButTenExactlyIs(): void {
		$limit = 10 * 1024 * 1024;
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, str_repeat('x', $limit), 'image/png']);
		$this->assertSame($limit, strlen($this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail')['body']));

		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, str_repeat('x', $limit + 1), 'image/png']);
		$this->assertFailsWith(ImmichError::Version, fn () => $this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail'));
	}

	// spec: IMMICH-001.32
	public function testAnEndlessImageWithoutContentLengthIsReadOnlyUpToTheLimitAndOneChunk(): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, CountingStream::open(null), 'image/png']);

		$this->assertFailsWith(ImmichError::Version, fn () => $this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail'));

		$this->assertGreaterThan(self::LIMIT, CountingStream::$bytesRead);
		$this->assertLessThanOrEqual(self::LIMIT + ImmichClient::CHUNK, CountingStream::$bytesRead);
	}

	// spec: IMMICH-001.32
	public function testAnEndlessJsonAnswerIsReadOnlyUpToTheLimitAndOneChunk(): void {
		$this->immichRoute('GET /users/me', static fn (): array => [200, CountingStream::open(null), 'application/json']);

		$this->assertFailsWith(ImmichError::Version, fn () => $this->client()->account($this->connection()));

		$this->assertGreaterThan(self::LIMIT, CountingStream::$bytesRead);
		$this->assertLessThanOrEqual(self::LIMIT + ImmichClient::CHUNK, CountingStream::$bytesRead);
	}

	// spec: IMMICH-001.32
	public function testAContentLengthAboveTheLimitIsRefusedBeforeAnyByteIsRead(): void {
		foreach (['GET /assets/' . self::ASSET . '/thumbnail' => 'image/png', 'GET /users/me' => 'application/json'] as $route => $type) {
			$this->immichRoute($route, static fn (): array => [200, CountingStream::open(self::LIMIT + 1), $type, (string)(self::LIMIT + 1)]);
		}

		$this->assertFailsWith(ImmichError::Version, fn () => $this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail'));
		$this->assertSame(0, CountingStream::$bytesRead);
		$this->assertFailsWith(ImmichError::Version, fn () => $this->client()->account($this->connection()));
		$this->assertSame(0, CountingStream::$bytesRead);
	}

	// spec: IMMICH-001.32
	public function testAStreamedBodyExactlyAtTheLimitIsAccepted(): void {
		$image = fopen('php://temp', 'r+');
		fwrite($image, str_repeat('x', self::LIMIT));
		rewind($image);
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, $image, 'image/png', (string)self::LIMIT]);
		$json = '{"id":"a","name":"' . str_repeat('n', self::LIMIT - strlen('{"id":"a","name":""}')) . '"}';
		$stream = fopen('php://temp', 'r+');
		fwrite($stream, $json);
		rewind($stream);
		$this->immichRoute('GET /users/me', static fn (): array => [200, $stream, 'application/json']);

		$this->assertSame(self::LIMIT, strlen($this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail')['body']));
		$this->assertSame(self::LIMIT, strlen($json));
		$this->assertSame('a', $this->client()->account($this->connection())['id']);
	}

	// spec: IMMICH-001.32
	public function testAnImageAndAJsonAnswerAreRequestedAsStreams(): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, 'bytes', 'image/png']);
		$this->immichAnswers('GET /users/me', 200, ['id' => 'a', 'name' => 'Alice']);

		$this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail');
		$this->client()->account($this->connection());

		$this->assertSame([true, true], array_map(static fn (array $request): mixed => $request['options']['stream'] ?? null, $this->immichRequests));
	}

	// spec: IMMICH-001.32
	public function testAStreamFailingMidWayIsImmichNotAnswering(): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, CountingStream::open(null, fails: true), 'image/png']);

		$this->assertFailsWith(ImmichError::Unreachable, fn () => $this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail'));
	}

	// spec: IMMICH-002.20
	public function testAPreviewImmichDoesNotKnowIsAnUnknownAsset(): void {
		foreach ([404, 400] as $status) {
			$this->immichAnswers('GET /assets/' . self::ASSET . '/thumbnail', $status, ['message' => 'Not found or no asset.view access']);

			$this->assertFailsWith(ImmichError::UnknownAsset, fn () => $this->client()->thumbnail($this->connection(), self::ASSET, 'thumbnail'));
		}
	}

	/** @return array<string, array{int}> */
	public static function busyStatuses(): array {
		return ['rate limited' => [429], 'unavailable' => [503]];
	}

	// spec: IMMICH-001.31
	#[DataProvider('busyStatuses')]
	public function testABusyImmichIsAskedAgainAfterAShortPauseAndTheThirdAnswerCounts(int $status): void {
		$answers = [$status, $status, 200];
		$this->immichRoute('POST /search/metadata', static function () use (&$answers): array {
			return [(int)array_shift($answers), '{"assets":{"items":[],"nextCursor":null}}', 'application/json'];
		});

		$this->assertSame(['items' => [], 'nextCursor' => null], $this->client()->search($this->connection(), []));
		$this->assertCount(3, $this->immichRequests);
		$this->assertSame([500, 1_000], $this->clock->waits);
	}

	// spec: IMMICH-001.31
	#[DataProvider('busyStatuses')]
	public function testAnImmichBusyThroughEveryTryIsBusyAfterThreeCalls(int $status): void {
		$this->immichAnswers('POST /search/metadata', $status, ['message' => 'ThrottlerException: Too Many Requests']);

		$this->assertFailsWith(ImmichError::Busy, fn () => $this->client()->search($this->connection(), []));
		$this->assertCount(3, $this->immichRequests);
		$this->assertSame([500, 1_000], $this->clock->waits);
	}

	// spec: IMMICH-001.31
	public function testAnotherServerFailureIsUnreachableAtOnceWithoutAPause(): void {
		$this->immichAnswers('POST /search/metadata', 500);

		$this->assertFailsWith(ImmichError::Unreachable, fn () => $this->client()->search($this->connection(), []));
		$this->assertCount(1, $this->immichRequests);
		$this->assertSame([], $this->clock->waits);
	}

	// spec: IMMICH-001.31
	public function testABadRequestOnAnUpdateIsRejectedAndOnAnUnknownAssetIsUnknown(): void {
		$this->immichAnswers('PUT /assets/' . self::ASSET, 400, ['message' => ['rating must not be less than -1']]);
		$this->assertFailsWith(ImmichError::Rejected, fn () => $this->client()->update($this->connection(), self::ASSET, ['rating' => 9]));

		$this->immichAnswers('PUT /assets/' . self::ASSET, 404, ['message' => 'Not found']);
		$this->assertFailsWith(ImmichError::UnknownAsset, fn () => $this->client()->update($this->connection(), self::ASSET, ['rating' => 4]));

		$this->immichAnswers('DELETE /assets', 400, ['message' => 'Not found or no asset.delete access']);
		$this->assertFailsWith(ImmichError::UnknownAsset, fn () => $this->client()->trash($this->connection(), [self::ASSET]));
	}

	// spec: IMMICH-001.31
	public function testTheSharedAlbumsAreOneCallWithTheSharedFilter(): void {
		$this->immichAnswers('GET /albums', 200, []);

		$this->assertSame([], $this->client()->sharedAlbums($this->connection()));
		$this->assertSame(['shared' => 'true'], $this->immichRequests[0]['options']['query']);
	}

	private function client(): ImmichClient {
		return new ImmichClient($this->immichClients(), $this->files, $this->logger, $this->clock);
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', self::KEY_FILE, false);
	}
}
