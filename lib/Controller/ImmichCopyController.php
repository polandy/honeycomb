<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Service\ImmichCopy\CopyAssetFacts;
use OCA\Honeycomb\Service\ImmichCopy\ImmichCopy;
use OCA\Honeycomb\Service\ImmichCopy\ImmichCopyCheck;
use OCA\Honeycomb\Service\ImmichCopy\ImmichCopyFacts;
use OCA\Honeycomb\Service\ImmichCopy\ImmichRemoval;
use OCA\Honeycomb\Service\ImmichCopy\ImmichRestore;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** The move to Nextcloud: the assets' facts, the target's names, the verified copy of one picture (IMMICH-008) and the removal of verified pictures from Immich (IMMICH-009). */
final class ImmichCopyController extends Controller {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private Connections $connections,
		private ImmichCopyFacts $facts,
		private ImmichCopyCheck $check,
		private ImmichCopy $copy,
		private ImmichRemoval $removal,
		private ImmichRestore $restoring,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * What a copy needs of up to 100 assets, their live photos' motion parts with them (IMMICH-008.2).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/copy/facts')]
	public function facts(string $connectionId, mixed $assetIds = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['assets' => array_values(array_map(
			static fn (CopyAssetFacts $facts): array => $facts->toArray(),
			$this->facts->of($this->connections->find($user->getUID(), $connectionId), ImmichCopyFacts::idsFromRequest($assetIds)),
		))]));
	}

	/**
	 * What the target folder holds at the pictures' new names (IMMICH-008.11).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/copy/check')]
	public function check(string $connectionId, mixed $target = null, mixed $pictures = null): Response {
		return $this->api->forUser(function (IUser $user) use ($connectionId, $target, $pictures): Response {
			$connection = $this->connections->find($user->getUID(), $connectionId);
			return new JSONResponse($this->check->check($user, $connection, ['target' => $target, 'pictures' => $pictures]));
		});
	}

	/**
	 * Copies one picture into the target folder, verified against Immich before it gets its name (IMMICH-008.12).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/copy')]
	public function copyPicture(string $connectionId, mixed $target = null, mixed $picture = null, mixed $sidecar = null, mixed $conflict = null, mixed $before = null, mixed $sidecarWritten = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->copy->copyPicture(
			$user,
			$this->connections->find($user->getUID(), $connectionId),
			['target' => $target, 'picture' => $picture, 'sidecar' => $sidecar, 'conflict' => $conflict, 'before' => $before, 'sidecarWritten' => $sidecarWritten],
		)));
	}

	/**
	 * Moves up to 100 assets whose copy is verified to Immich's trash, each picture rechecked and whole (IMMICH-009).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/remove')]
	public function remove(string $connectionId, mixed $assetIds = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->removal->remove(
			$user,
			$this->connections->find($user->getUID(), $connectionId),
			$assetIds,
		)));
	}

	/**
	 * Takes up to 100 assets the removal moved to Immich's trash back out, each picture whole (IMMICH-009.22).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/immich/{connectionId}/restore')]
	public function restore(string $connectionId, mixed $assetIds = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->restoring->restore(
			$this->connections->find($user->getUID(), $connectionId),
			$assetIds,
		)));
	}
}
