<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Duplicates\DuplicateRun;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class DuplicateRunController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private DuplicateRun $run,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Where the library hashing stands (DUPLICATES-003).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/duplicates/run')]
	public function status(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['run' => $this->run->status($user)]));
	}

	/**
	 * Queues the library hashing of each root (DUPLICATES-003.2).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/duplicates/run')]
	public function start(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['run' => $this->run->start($user)]));
	}

	/**
	 * Takes the queued library hashing away, keeping where it stopped (DUPLICATES-003.3).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'DELETE', url: '/api/v1/duplicates/run')]
	public function stop(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['run' => $this->run->stop($user)]));
	}
}
