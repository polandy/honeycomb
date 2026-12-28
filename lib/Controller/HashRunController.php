<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Hash\HashRuns;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class HashRunController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private HashRuns $runs,
		private LibraryRootsGuard $roots,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The user's server hash runs (SERIES-011.10).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/visual-hashes/runs')]
	public function runs(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['runs' => $this->runs->list($user)]));
	}

	/**
	 * Queues a server hash run of each folder and answers the runs (SERIES-011.11).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/visual-hashes/runs')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function queue(mixed $paths = null): Response {
		return $this->api->forUser(function (IUser $user) use ($paths): Response {
			$folders = HashRuns::paths($paths);
			foreach ($folders as $path) {
				$this->roots->ensureInside($user, $path);
			}
			$this->runs->queue($user, $folders);
			return new JSONResponse(['runs' => $this->runs->list($user)]);
		});
	}
}
