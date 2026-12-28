<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ImmichAlbumDone;
use OCA\Honeycomb\Immich\ImmichAlbums;
use OCA\Honeycomb\Immich\ImmichImages;
use OCA\Honeycomb\Immich\ImmichPictureSource;
use OCA\Honeycomb\Immich\ImmichStatus;
use OCA\Honeycomb\Immich\ImmichWrite;
use OCA\Honeycomb\Immich\ImmichWriteCandidates;
use OCA\Honeycomb\Immich\ImmichWriteCheck;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\DataDisplayResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class ImmichController extends Controller {
	private const int PAGE_SIZE = 100;

	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private Connections $connections,
		private ImmichStatus $status,
		private ImmichPictureSource $source,
		private ImmichWriteCheck $writeCheck,
		private ImmichWriteCandidates $writeCandidates,
		private ImmichWrite $write,
		private ImmichAlbums $albums,
		private ImmichAlbumDone $albumDone,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The user's Immich connections, without key or key file, and none when not configured (IMMICH-001.1, IMMICH-001.2).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/immich/connections')]
	public function connections(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse([
			'connections' => $this->connections->isConfigured()
				? array_map(static fn (Connection $connection): array => $connection->toArray(), $this->connections->forUser($user->getUID()))
				: [],
		]));
	}

	/**
	 * The connection's state, account, version and number of uploads (IMMICH-001.8).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/immich/{connectionId}/status')]
	public function status(string $connectionId): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->status->of($this->connections->find($user->getUID(), $connectionId)),
		));
	}

	/**
	 * One page of the connection's uploads that pass the filters (IMMICH-002.1), from an asset on `from` (IMMICH-002.34), within an album on `albumId` (IMMICH-005.22).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/assets')]
	public function assets(string $connectionId, array $filters = [], ?string $cursor = null, int $size = self::PAGE_SIZE, ?array $from = null, mixed $albumId = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->source->listing($this->connections->find($user->getUID(), $connectionId), ['filters' => $filters, 'cursor' => $cursor, 'size' => $size, 'from' => $from, 'albumId' => $albumId]),
		));
	}

	/**
	 * Saves the whole decision of each asset under the connection, without asking Immich (IMMICH-003.1).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/immich/{connectionId}/decisions')]
	public function decisions(string $connectionId, mixed $decisions = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->source->decide($this->connections->find($user->getUID(), $connectionId), $decisions),
		));
	}

	/**
	 * The server's numbers for the toolbar, the flag chips and each filter option (IMMICH-002.13), within an album on `albumId` (IMMICH-005.23).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/counts')]
	public function counts(string $connectionId, array $filters = [], array $periods = [], mixed $albumId = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->source->counts($this->connections->find($user->getUID(), $connectionId), ['filters' => $filters, 'periods' => $periods, 'albumId' => $albumId]),
		));
	}

	/**
	 * Immich's state of the assets a write affects, reloaded for its conflicts (IMMICH-004.18).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/write/check')]
	public function writeCheck(string $connectionId, mixed $assetIds = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->writeCheck->check($this->connections->find($user->getUID(), $connectionId), $assetIds),
		));
	}

	/**
	 * One page of the connection's albums, the most recently modified first (IMMICH-005.1).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/immich/{connectionId}/albums')]
	public function albums(string $connectionId, mixed $cursor = null, ?int $size = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->albums->page($this->connections->find($user->getUID(), $connectionId), $cursor, $size),
		));
	}

	/**
	 * An album's assets, picked, rejected and undecided ones, its newest capture time and the user's Done status (IMMICH-005.8, IMMICH-005.15).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/immich/{connectionId}/albums/{albumId}/summary')]
	public function albumSummary(string $connectionId, string $albumId): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->albumDone->summary($this->connections->find($user->getUID(), $connectionId), $albumId),
		));
	}

	/**
	 * Marks the album done for the user, with the assets it holds now or the `assets` they saw; Immich is not written (IMMICH-005.12).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/immich/{connectionId}/albums/{albumId}/done')]
	public function albumDone(string $connectionId, string $albumId, mixed $assets = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->albumDone->mark($this->connections->find($user->getUID(), $connectionId), $albumId, $assets),
		));
	}

	/**
	 * Reopens the album: removes the user's Done status (IMMICH-005.14).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'DELETE', url: '/api/v1/immich/{connectionId}/albums/{albumId}/done')]
	public function albumReopen(string $connectionId, string $albumId): Response {
		return $this->api->forUser(function (IUser $user) use ($connectionId, $albumId): Response {
			$this->albumDone->reopen($this->connections->find($user->getUID(), $connectionId), $albumId);
			return new Response(Http::STATUS_NO_CONTENT);
		});
	}

	/**
	 * How many albums the connection holds and how many the user marked done (IMMICH-005.19).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/immich/{connectionId}/albums/done')]
	public function albumsDone(string $connectionId): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->albumDone->tally($this->connections->find($user->getUID(), $connectionId)),
		));
	}

	/**
	 * One page of the user's decisions on the connection with what was last written, from honeycomb's tables (IMMICH-004.22).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/immich/{connectionId}/write/candidates')]
	public function writeCandidates(string $connectionId, mixed $cursor = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->writeCandidates->page($this->connections->find($user->getUID(), $connectionId), $cursor),
		));
	}

	/**
	 * Sends one block of the write plan's changes to Immich and answers each asset's result (IMMICH-004.19).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/write')]
	public function write(string $connectionId, mixed $assets = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(
			$this->write->write($this->connections->find($user->getUID(), $connectionId), $assets),
		));
	}

	/**
	 * Immich's thumbnail or preview of the asset, immutable for a year only when asked with its version `v` (IMMICH-002.16, IMMICH-002.42).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[UserRateLimit(limit: ReadRateLimit::IMAGE_LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/immich/{connectionId}/assets/{assetId}/image')]
	public function image(string $connectionId, string $assetId, string $size, ?string $v = null): Response {
		return $this->api->forUser(function (IUser $user) use ($connectionId, $assetId, $size, $v): Response {
			$cache = ImmichImages::cacheControl($v);
			$image = $this->source->image($this->connections->find($user->getUID(), $connectionId), ['assetId' => $assetId, 'size' => $size]);
			return new DataDisplayResponse($image['body'], Http::STATUS_OK, ['Content-Type' => $image['type'], 'Cache-Control' => $cache, 'X-Content-Type-Options' => 'nosniff']);
		});
	}
}
