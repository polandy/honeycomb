<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Trash\RejectsTrashJob;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/**
 * The user's server-side delete-rejected run: start, status, step, Stop, Try again, delete for good and dismiss (DELETE-005.44–.48, ADR 0108).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class RejectsRunController extends Controller {
	/** The seconds one step request of the page moves pictures, short enough that the counts and the grid follow (DELETE-005.45). */
	public const int STEP_SECONDS = 3;

	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private RejectsTrashJob $job,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Starts the confirmed delete as the user's run, or adds it to the run that is on, answering it in full; with `$runId` a later part joins that run, answered without pictures (DELETE-005.44, .53).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/library/rejects/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function start(array $pictures = [], string $runId = ''): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($runId === '' ? $this->job->start($user, $pictures) : $this->job->add($user, $runId, $pictures)));
	}

	/**
	 * The user's run with the answers after `$after`, in full with `$full=1`, or null (DELETE-005.46).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/library/rejects/run')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function status(int $after = 0, string $full = '0'): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->status($user, $after, $full === '1')));
	}

	/**
	 * Moves the run's next pictures for a few seconds while a page is open, then answers it after `$after` (DELETE-005.45).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/library/rejects/run/step')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function step(int $after = 0): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->step($user, self::STEP_SECONDS, $after)));
	}

	/**
	 * Stops the run after the chunk in flight (DELETE-005.12).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/library/rejects/run/stop')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function stop(int $after = 0): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->stop($user, $after)));
	}

	/**
	 * *Try again*: queues the failed pictures again (DELETE-005.29).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/library/rejects/run/retry')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function retry(int $after = 0): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->retry($user, $after)));
	}

	/**
	 * Queues the confirmed files the trash bin would not keep, to be deleted for good (DELETE-005.14).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/library/rejects/run/permanent')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function permanent(array $fileIds = [], int $after = 0): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->job->permanently($user, $fileIds, $after)));
	}

	/**
	 * Forgets the user's ended run, so its end leaves the strip (DELETE-005.15).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'DELETE', url: '/api/v1/library/rejects/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function dismiss(): Response {
		return $this->api->forUser(function (IUser $user): Response {
			$this->job->dismiss($user);
			return new JSONResponse(['run' => null]);
		});
	}
}
