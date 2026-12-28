<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarScan;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class OrphanedSidecarController extends Controller {
	/** The seconds one run request of the page moves sidecars, well inside a proxy's time limit (XMP-009.26). */
	public const int RUN_SECONDS = 10;

	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private OrphanedSidecarScan $scan,
		private OrphanedSidecarJob $job,
		private LibraryRootsGuard $roots,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The next page of the orphaned sidecars below `$path`, changing nothing (XMP-009).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/sidecars/orphaned')]
	public function orphaned(string $path = '', string $cursor = ''): Response {
		return $this->api->forUser(function (IUser $user) use ($path, $cursor): Response {
			$this->roots->ensureInside($user, $path);
			return new JSONResponse($this->scan->page($user, $path, $cursor));
		});
	}

	/**
	 * Starts the move of the confirmed sidecars to the trash bin as the user's server job, `409` while one runs; with `$part` adds a later part to the job of `$path` (XMP-009.25).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/sidecars/orphaned/job')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function start(string $path = '', array $sidecars = [], bool $part = false): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($part ? $this->job->add($user, $path, $sidecars) : $this->job->start($user, $path, $sidecars)));
	}

	/**
	 * The user's job: its counts while it runs, its report once it ended, or null (XMP-009.29).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/sidecars/orphaned/job')]
	public function status(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->status($user)));
	}

	/**
	 * Moves the job's next sidecars for a few seconds while the page is open, then answers its status (XMP-009.26).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/sidecars/orphaned/job/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function run(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->step($user, self::RUN_SECONDS)));
	}

	/**
	 * Stops the job after the chunk in flight (XMP-009.28).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/sidecars/orphaned/job/stop')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function stop(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->stop($user)));
	}

	/**
	 * Forgets the user's ended job and its report (XMP-009.29).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'DELETE', url: '/api/v1/sidecars/orphaned/job')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function dismiss(): Response {
		return $this->api->forUser(function (IUser $user): Response {
			$this->job->dismiss($user);
			return new JSONResponse(['job' => null]);
		});
	}
}
