<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\Controller\ImmichController;
use OCA\Honeycomb\Immich\AlbumCursors;
use OCA\Honeycomb\Immich\AssetEntries;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ConnectionsFileShape;
use OCA\Honeycomb\Immich\DecidedPages;
use OCA\Honeycomb\Immich\ImmichAlbumDone;
use OCA\Honeycomb\Immich\ImmichAlbums;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichCounts;
use OCA\Honeycomb\Immich\ImmichDecisions;
use OCA\Honeycomb\Immich\ImmichImages;
use OCA\Honeycomb\Immich\ImmichListing;
use OCA\Honeycomb\Immich\ImmichPictureSource;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\ImmichStatus;
use OCA\Honeycomb\Immich\ImmichWrite;
use OCA\Honeycomb\Immich\ImmichWriteCandidates;
use OCA\Honeycomb\Immich\ImmichWriteCheck;
use OCA\Honeycomb\Immich\ListingCursors;
use OCA\Honeycomb\Tests\FakeHmac;
use OCA\Honeycomb\Tests\Immich\ClassifiesKinds;
use OCA\Honeycomb\Tests\Immich\FakeAlbumDoneStore;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCA\Honeycomb\Tests\Immich\FakeImmichDecisionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichServer;
use OCA\Honeycomb\Tests\Immich\FakeLocalFiles;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCA\Honeycomb\Tests\Immich\FakesWriteStats;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeCopyRecordStore;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\DataDisplayResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IAppConfig;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Security\ICrypto;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class ImmichControllerTest extends TestCase {
	use ClassifiesKinds;
	use FakeImmichServer;
	use ProtectsOriginals;
	use FakesWriteStats;

	private const string FILE = '/run/secrets/honeycomb/connections.json';
	private const string ASSET = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	private const string ALBUM = 'a1b2c3d4-0000-4000-8000-000000000001';

	private FakeLocalFiles $files;
	private FakeImmichDecisionStore $decisions;
	private FakeAlbumDoneStore $albumDone;
	private string $configured = self::FILE;

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLocalFiles();
		$this->files->files[self::FILE] = json_encode(['version' => 1, 'connections' => [
			['id' => 'alice-phone', 'user' => 'alice', 'label' => 'My phone', 'url' => 'http://immich-server:2283', 'keyFile' => '/keys/alice-phone.key'],
			['id' => 'bob-phone', 'user' => 'bob', 'label' => 'Phone', 'url' => 'http://immich-server:2283', 'keyFile' => '/keys/bob-phone.key'],
		]], JSON_THROW_ON_ERROR);
		$this->files->files['/keys/alice-phone.key'] = 'key-a';
		$this->files->files['/keys/bob-phone.key'] = 'key-b';
		$this->decisions = new FakeImmichDecisionStore();
		$this->albumDone = new FakeAlbumDoneStore();
	}

	public function testTheRoutesAreForSignedInUsersAndOnlyTheImageSkipsTheCsrfCheck(): void {
		$routes = [];
		foreach (['connections', 'status', 'assets', 'image', 'decisions', 'counts', 'writeCheck', 'writeCandidates', 'write', 'albums', 'albumSummary', 'albumDone', 'albumReopen', 'albumsDone'] as $method) {
			$reflection = new ReflectionMethod(ImmichController::class, $method);
			$this->assertNotEmpty($reflection->getAttributes(NoAdminRequired::class));
			$route = $reflection->getAttributes(FrontpageRoute::class)[0]->getArguments();
			$routes[$method] = [$route['verb'], $route['url'], $reflection->getAttributes(NoCSRFRequired::class) !== []];
		}

		$this->assertSame([
			'connections' => ['GET', '/api/v1/immich/connections', false],
			'status' => ['GET', '/api/v1/immich/{connectionId}/status', false],
			'assets' => ['POST', '/api/v1/immich/{connectionId}/assets', false],
			'image' => ['GET', '/api/v1/immich/{connectionId}/assets/{assetId}/image', true],
			'decisions' => ['PUT', '/api/v1/immich/{connectionId}/decisions', false],
			'counts' => ['POST', '/api/v1/immich/{connectionId}/counts', false],
			'writeCheck' => ['POST', '/api/v1/immich/{connectionId}/write/check', false],
			'writeCandidates' => ['GET', '/api/v1/immich/{connectionId}/write/candidates', false],
			'write' => ['POST', '/api/v1/immich/{connectionId}/write', false],
			'albums' => ['GET', '/api/v1/immich/{connectionId}/albums', false],
			'albumSummary' => ['GET', '/api/v1/immich/{connectionId}/albums/{albumId}/summary', false],
			'albumDone' => ['PUT', '/api/v1/immich/{connectionId}/albums/{albumId}/done', false],
			'albumReopen' => ['DELETE', '/api/v1/immich/{connectionId}/albums/{albumId}/done', false],
			'albumsDone' => ['GET', '/api/v1/immich/{connectionId}/albums/done', false],
		], $routes);
	}

	public function testWithoutAUserEveryRouteIsUnauthorised(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(false)->connections()->getStatus());
	}

	// spec: IMMICH-001.2
	public function testTheConnectionsAreTheUsersOwn(): void {
		$this->assertAnswer(Http::STATUS_OK, ['connections' => [['id' => 'alice-phone', 'label' => 'My phone', 'url' => 'http://immich-server:2283', 'picksAsFavorites' => false]]], $this->controller()->connections());
	}

	// spec: IMMICH-001.1
	public function testWithoutTheAppConfigTheConnectionsAreEmpty(): void {
		$this->configured = '';

		$this->assertAnswer(Http::STATUS_OK, ['connections' => []], $this->controller()->connections());
	}

	// spec: IMMICH-001.3
	public function testABrokenFileIsUnavailableWithoutItsPathOrViolation(): void {
		$this->files->files[self::FILE] = '{"version": 2, "connections": []}';

		$this->assertAnswer(Http::STATUS_SERVICE_UNAVAILABLE, ['error' => 'connections-file'], $this->controller()->connections());
	}

	// spec: IMMICH-001.5
	public function testSomeoneElsesConnectionIsUnknownOnEveryRouteBeforeAKeyIsRead(): void {
		$controller = $this->controller();
		foreach ([$controller->status('bob-phone'), $controller->assets('bob-phone'), $controller->image('bob-phone', self::ASSET, 'thumbnail'), $controller->status('nobody'), $controller->counts('bob-phone'), $controller->writeCheck('bob-phone', [self::ASSET]), $controller->writeCandidates('bob-phone'), $controller->write('bob-phone', [['assetId' => self::ASSET, 'immichRating' => null]]), $controller->albums('bob-phone'), $controller->albumSummary('bob-phone', self::ALBUM), $controller->albumDone('bob-phone', self::ALBUM), $controller->albumReopen('bob-phone', self::ALBUM), $controller->albumsDone('bob-phone')] as $answer) {
			$this->assertAnswer(Http::STATUS_NOT_FOUND, ['error' => 'unknown-connection'], $answer);
		}
		$this->assertSame(array_fill(0, 13, self::FILE), $this->files->reads);
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-003.6
	public function testASaveForSomeoneElsesConnectionIsUnknownAndSavesNothing(): void {
		$this->assertAnswer(Http::STATUS_NOT_FOUND, ['error' => 'unknown-connection'], $this->controller()->decisions('bob-phone', [$this->decision()]));
		$this->assertSame([], $this->decisions->rows);
	}

	// spec: IMMICH-003.7
	public function testASaveWhileImmichIsDownSucceedsWithoutAskingIt(): void {
		$this->immichDown('GET /server/version');
		$this->immichDown('POST /search/metadata');

		$this->assertAnswer(Http::STATUS_OK, ['saved' => [self::ASSET]], $this->controller()->decisions('alice-phone', [$this->decision()]));
		$this->assertSame([], $this->immichRequests);
		$this->assertCount(1, $this->decisions->rows);
	}

	// spec: IMMICH-003.5
	public function testAMalformedSaveIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->decisions('alice-phone', [[...$this->decision(), 'rating' => 6]]));
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->decisions('alice-phone'));
	}

	// spec: IMMICH-002.25, IMMICH-006.14
	public function testAMalformedCountsRequestIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->counts('alice-phone', ['kinds' => ['panorama']]));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-001.8
	public function testAnUnreachableImmichFailsTheListingButTheStatusReports(): void {
		$this->immichDown('GET /server/version');
		$this->immichDown('POST /search/metadata');

		$this->assertAnswer(Http::STATUS_BAD_GATEWAY, ['error' => 'unreachable'], $this->controller()->assets('alice-phone'));
		$this->assertAnswer(Http::STATUS_OK, ['state' => 'unreachable', 'account' => null, 'version' => null, 'total' => null], $this->controller()->status('alice-phone'));
	}

	// spec: IMMICH-002.5, IMMICH-006.14
	public function testAMalformedListingIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->assets('alice-phone', ['kinds' => ['panorama']]));
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->assets('alice-phone', [], null, 251));
	}

	// spec: IMMICH-005.42
	public function testAnAlbumImmichNoLongerHoldsIsUnknownOnTheListingAndTheCounts(): void {
		$this->immichAnswers('GET /albums', 200, []);
		$album = 'a1b2c3d4-0000-4000-8000-000000000001';

		$this->assertAnswer(Http::STATUS_NOT_FOUND, ['error' => 'unknown-album'], $this->controller()->assets('alice-phone', [], null, 100, null, $album));
		$this->assertAnswer(Http::STATUS_NOT_FOUND, ['error' => 'unknown-album'], $this->controller()->counts('alice-phone', [], [], $album));
	}

	// spec: IMMICH-005.22
	public function testAMalformedAlbumIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->assets('alice-phone', [], null, 100, null, 'Iceland'));
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->counts('alice-phone', [], [], ['x']));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-005.1
	public function testTheAlbumsAreAPageOfTheConnectionsAlbums(): void {
		$this->immichAnswers('GET /albums', 200, [['id' => self::ALBUM, 'albumName' => 'Iceland', 'shared' => false, 'updatedAt' => '2026-11-20T18:00:00.000Z']]);

		$this->assertAnswer(Http::STATUS_OK, ['albums' => [['albumId' => self::ALBUM, 'name' => 'Iceland', 'shared' => false, 'owned' => true, 'updatedAt' => '2026-11-20T18:00:00.000Z', 'coverAssetId' => null]], 'nextCursor' => null], $this->controller()->albums('alice-phone'));
	}

	// spec: IMMICH-005.3
	public function testAnAlbumPageOfAnotherSizeIsABadRequestThatAsksNothing(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->albums('alice-phone', null, 101));
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->albums('alice-phone', 'forged', 50));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-005.32
	public function testAKeyWithoutTheAlbumScopeIsForbiddenNamingIt(): void {
		$this->immichAnswers('GET /albums', 403, ['message' => 'Missing required permission: album.read']);

		$this->assertAnswer(Http::STATUS_FORBIDDEN, ['error' => 'scope', 'scope' => 'album.read'], $this->controller()->albums('alice-phone'));
	}

	// spec: IMMICH-005.8, IMMICH-005.10
	public function testTheSummaryOfAnEmptyAlbumIsZeros(): void {
		$this->immichAnswers('GET /albums', 200, [['id' => self::ALBUM, 'albumName' => 'Iceland']]);
		$this->immichAnswers('POST /search/metadata', 200, ['albums' => ['count' => 0, 'facets' => [], 'items' => [], 'total' => 0], 'assets' => ['count' => 0, 'facets' => [], 'items' => [], 'nextPage' => null, 'total' => 0]]);

		$this->assertAnswer(Http::STATUS_OK, ['assetCount' => 0, 'picked' => 0, 'rejected' => 0, 'undecided' => 0, 'newestAt' => null, 'done' => null], $this->controller()->albumSummary('alice-phone', self::ALBUM));
	}

	// spec: IMMICH-005.42
	public function testTheSummaryOfAnAlbumImmichNoLongerHoldsIsUnknown(): void {
		$this->immichAnswers('GET /albums', 200, []);

		$this->assertAnswer(Http::STATUS_NOT_FOUND, ['error' => 'unknown-album'], $this->controller()->albumSummary('alice-phone', self::ALBUM));
	}

	// spec: IMMICH-005.12, IMMICH-005.15
	public function testMarkingAnAlbumDoneStoresItAndTheSummaryCarriesIt(): void {
		$this->immichAnswers('GET /albums', 200, [['id' => self::ALBUM, 'albumName' => 'Iceland']]);
		$this->immichAnswers('POST /search/metadata', 200, ['albums' => ['count' => 0, 'facets' => [], 'items' => [], 'total' => 0], 'assets' => ['count' => 0, 'facets' => [], 'items' => [], 'nextPage' => null, 'total' => 0]]);

		$this->assertAnswer(Http::STATUS_OK, ['at' => 1_795_000_000, 'assets' => 0], $this->controller()->albumDone('alice-phone', self::ALBUM));
		$this->assertSame(['alice/alice-phone/' . self::ALBUM], array_keys($this->albumDone->rows));
		$this->assertAnswer(Http::STATUS_OK, ['assetCount' => 0, 'picked' => 0, 'rejected' => 0, 'undecided' => 0, 'newestAt' => null, 'done' => ['at' => 1_795_000_000, 'assets' => 0]], $this->controller()->albumSummary('alice-phone', self::ALBUM));
	}

	// spec: IMMICH-005.14
	public function testReopeningAnAlbumRemovesItsStatus(): void {
		$this->immichAnswers('GET /albums', 200, [['id' => self::ALBUM, 'albumName' => 'Iceland']]);
		$this->controller()->albumDone('alice-phone', self::ALBUM, 3);

		$this->assertSame(Http::STATUS_NO_CONTENT, $this->controller()->albumReopen('alice-phone', self::ALBUM)->getStatus());
		$this->assertSame([], $this->albumDone->rows);
	}

	// spec: IMMICH-005.41
	public function testMarkingAnAlbumDoneWhileImmichIsDownKeepsTheGivenCount(): void {
		$this->immichDown('GET /albums');

		$this->assertAnswer(Http::STATUS_OK, ['at' => 1_795_000_000, 'assets' => 4], $this->controller()->albumDone('alice-phone', self::ALBUM, 4));
	}

	public function testAMalformedDoneRequestIsABadRequestThatStoresNothing(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->albumDone('alice-phone', self::ALBUM, -1));
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->albumDone('alice-phone', 'iceland', 3));
		$this->assertSame([], $this->albumDone->rows);
	}

	// spec: IMMICH-005.19
	public function testTheTallyCountsTheDoneAlbumsImmichStillLists(): void {
		$this->immichAnswers('GET /albums', 200, [['id' => self::ALBUM, 'albumName' => 'Iceland', 'shared' => false, 'updatedAt' => '2026-11-20T18:00:00.000Z'], ['id' => 'a1b2c3d4-0000-4000-8000-000000000002', 'albumName' => 'Norway', 'shared' => false, 'updatedAt' => '2026-11-20T18:00:00.000Z']]);
		$this->controller()->albumDone('alice-phone', self::ALBUM, 3);

		$this->assertAnswer(Http::STATUS_OK, ['done' => 1, 'albums' => 2], $this->controller()->albumsDone('alice-phone'));
	}

	// spec: IMMICH-005.43
	public function testTheTallyOfAnUnreachableImmichIsUnavailable(): void {
		$this->immichDown('GET /albums');

		$this->assertSame(Http::STATUS_BAD_GATEWAY, $this->controller()->albumsDone('alice-phone')->getStatus());
	}

	// spec: IMMICH-002.35
	public function testAMalformedFromIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->assets('alice-phone', [], null, 10, ['assetId' => 'not-an-id', 'takenAt' => 1]));
	}

	// spec: IMMICH-002.16, IMMICH-002.41
	public function testAPreviewIsImmichsImageWithTheTypeAndNosniff(): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (array $options): array => [200, 'webp-' . json_encode($options['query'] ?? null, JSON_THROW_ON_ERROR), 'image/webp']);

		$answer = $this->controller()->image('alice-phone', self::ASSET, 'thumbnail', 'v1');

		$this->assertInstanceOf(DataDisplayResponse::class, $answer);
		$this->assertSame('webp-{"size":"thumbnail"}', $answer->getData());
		/** @var array<string, string> $headers */
		$headers = (new \ReflectionProperty(Response::class, 'headers'))->getValue($answer);
		$this->assertSame(['image/webp', 'private, max-age=31536000, immutable', 'nosniff'], [$headers['Content-Type'], $headers['Cache-Control'], $headers['X-Content-Type-Options']]);
	}

	// spec: IMMICH-002.42
	public function testAPreviewWithAVersionIsImmutableAndWithoutOneCachedForFiveMinutes(): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, 'webp', 'image/webp']);

		$versioned = $this->controller()->image('alice-phone', self::ASSET, 'thumbnail', 'aB3_-9');
		$unversioned = $this->controller()->image('alice-phone', self::ASSET, 'thumbnail');

		$this->assertSame('private, max-age=31536000, immutable', $this->cacheControl($versioned));
		$this->assertSame('private, max-age=300', $this->cacheControl($unversioned));
		$this->assertSame('private, max-age=300', $this->cacheControl($this->controller()->image('alice-phone', self::ASSET, 'thumbnail', '')));
	}

	// spec: IMMICH-002.42
	public function testNoPreviewIsImmutableWithoutAValidVersion(): void {
		$this->immichRoute('GET /assets/' . self::ASSET . '/thumbnail', static fn (): array => [200, 'webp', 'image/webp']);

		foreach (['a.b', '2026-11-20T12:00:00.000Z', 'a b', 'a/b', "a\n", str_repeat('v', 129)] as $version) {
			$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->image('alice-phone', self::ASSET, 'thumbnail', $version));
		}
		$this->assertSame([], $this->immichRequests);
		$this->assertSame('private, max-age=31536000, immutable', $this->cacheControl($this->controller()->image('alice-phone', self::ASSET, 'thumbnail', str_repeat('v', 128))));
	}

	/** @param Response<*, *> $answer */
	private function cacheControl(Response $answer): string {
		/** @var array<string, string> $headers */
		$headers = (new \ReflectionProperty(Response::class, 'headers'))->getValue($answer);
		return $headers['Cache-Control'];
	}

	// spec: IMMICH-001.9
	public function testAPreviewWithoutAssetViewNamesTheScope(): void {
		$this->immichAnswers('GET /assets/' . self::ASSET . '/thumbnail', 403);

		$this->assertAnswer(Http::STATUS_FORBIDDEN, ['error' => 'scope', 'scope' => 'asset.view'], $this->controller()->image('alice-phone', self::ASSET, 'thumbnail'));
	}

	// spec: IMMICH-002.20
	public function testAPreviewOfAnUnknownAssetIsNotFound(): void {
		$this->assertAnswer(Http::STATUS_NOT_FOUND, ['error' => 'unknown-asset'], $this->controller()->image('alice-phone', self::ASSET, 'preview'));
	}

	public function testAPreviewOfAnotherSizeOrAMalformedIdIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->image('alice-phone', self::ASSET, 'original'));
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->image('alice-phone', '../users/me', 'thumbnail'));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-004.18
	public function testTheWriteCheckAnswersImmichsStateOfTheAssets(): void {
		$asset = ['id' => self::ASSET, 'updatedAt' => '2026-11-21T20:33:35.789Z', 'isFavorite' => true, 'isTrashed' => false, 'visibility' => 'timeline', 'stack' => null, 'exifInfo' => ['rating' => 4]];
		$this->immichAnswers('POST /search/metadata', 200, ['assets' => ['items' => [$asset], 'nextCursor' => null]]);
		$this->immichAnswers('GET /albums', 200, []);
		$this->immichAnswers('GET /api-keys/me', 200, ['permissions' => ['asset.read']]);
		$this->assertAnswer(Http::STATUS_OK, ['assets' => [[
			'assetId' => self::ASSET, 'updatedAt' => '2026-11-21T20:33:35.789Z', 'rating' => 4, 'favorite' => true, 'trashed' => false,
			'archived' => false, 'sharedAlbum' => null, 'stackSize' => null,
		]], 'canDelete' => false], $this->controller()->writeCheck('alice-phone', [self::ASSET]));
	}

	// spec: IMMICH-004.18
	public function testAMalformedWriteCheckIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->writeCheck('alice-phone', null));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-004.22
	public function testTheWriteCandidatesComeFromTheTablesWithoutAskingImmich(): void {
		$this->controller()->decisions('alice-phone', [$this->decision()]);

		$candidate = ['assetId' => self::ASSET, 'decision' => ['rating' => 3, 'colourLabel' => null, 'flag' => 'picked', 'keepRaw' => false], 'written' => null, 'decidedUpdatedAt' => '2026-11-19T08:00:00.000Z'];
		$this->assertAnswer(Http::STATUS_OK, ['candidates' => [$candidate], 'nextCursor' => null], $this->controller()->writeCandidates('alice-phone'));
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->writeCandidates('alice-phone', 'zzz'));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-004.19
	public function testTheWriteAnswersEachAssetsResult(): void {
		$this->controller()->decisions('alice-phone', [$this->decision()]);
		$this->immichAnswers('PUT /assets/' . self::ASSET, 200, ['id' => self::ASSET]);

		$this->assertAnswer(Http::STATUS_OK, ['results' => [['assetId' => self::ASSET, 'state' => 'written']]], $this->controller()->write('alice-phone', [['assetId' => self::ASSET, 'favorite' => true, 'immichRating' => 3]]));
		$this->assertSame(['isFavorite' => true], $this->lastImmichBody('PUT /assets/' . self::ASSET));
	}

	// spec: IMMICH-004.2
	public function testAWriteAskingForForceIsABadRequest(): void {
		$this->assertAnswer(Http::STATUS_BAD_REQUEST, ['error' => 'request'], $this->controller()->write('alice-phone', [['assetId' => self::ASSET, 'trash' => true, 'force' => true, 'immichRating' => null]]));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-004.42
	public function testProtectedOriginalsAnswerAWriteWithATrashWithProtected(): void {
		$this->protectOriginals = 'yes';

		$this->assertAnswer(Http::STATUS_FORBIDDEN, ['error' => 'protected'], $this->controller()->write('alice-phone', [['assetId' => self::ASSET, 'trash' => true, 'immichRating' => null]]));
		$this->assertSame([], $this->immichRequests);
	}

	/** @return array<string, mixed> */
	private function decision(): array {
		return ['assetId' => self::ASSET, 'rating' => 3, 'colourLabel' => null, 'flag' => 'picked', 'keepRaw' => false, 'takenAt' => 1_794_990_000, 'cameraModel' => null, 'kind' => 'photo', 'assetUpdatedAt' => '2026-11-19T08:00:00.000Z'];
	}

	/**
	 * @param array<string, mixed> $body
	 * @param Response<*, *> $answer
	 */
	private function assertAnswer(int $status, array $body, Response $answer): void {
		$this->assertInstanceOf(JSONResponse::class, $answer);
		$this->assertSame([$status, $body], [$answer->getStatus(), $answer->getData()]);
	}

	private function controller(bool $loggedIn = true): ImmichController {
		$user = $this->createConfiguredStub(IUser::class, ['getUID' => 'alice']);
		$session = $this->createConfiguredStub(IUserSession::class, ['getUser' => $loggedIn ? $user : null]);
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (): string => $this->configured);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_795_000_000);
		$crypto = $this->createStub(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(static fn (string $message): string => FakeHmac::of($message));
		$logger = new FakeLogger();
		$client = new ImmichClient($this->immichClients(), $this->files, $logger, new FakeClock());
		$filter = new ImmichSearchFilter();
		$cursors = new ListingCursors($crypto);
		$entries = new AssetEntries(new FakeCopyRecordStore(), $this->classifiedKinds());
		return new ImmichController(
			'honeycomb',
			$this->createStub(IRequest::class),
			ApiResponseFixture::make($session, $this->createStub(IRequest::class)),
			new Connections($config, $this->files, new ConnectionsFileShape(), $logger),
			new ImmichStatus($client, $filter),
			new ImmichPictureSource(
				new ImmichListing($client, $filter, $cursors, $entries, $time, $this->decisions, new DecidedPages($client, $filter, $cursors, $entries, $this->decisions, $this->kindStore()), $this->classifiedKinds()),
				new ImmichCounts($client, $filter, $this->decisions, $time, $this->classifiedKinds(), new FakeCacheFactory()),
				new ImmichImages($client),
				new ImmichDecisions($this->decisions, $time),
			),
			new ImmichWriteCheck($client, $filter),
			new ImmichWriteCandidates($this->decisions),
			new ImmichWrite($client, $this->decisions, $time, $this->writeStats($time, 1_795_000_000), $this->originalsGuard()),
			new ImmichAlbums($client, new AlbumCursors($crypto)),
			new ImmichAlbumDone($client, new ImmichCounts($client, $filter, $this->decisions, $time, $this->classifiedKinds(), new FakeCacheFactory()), $this->albumDone, $time),
		);
	}
}
