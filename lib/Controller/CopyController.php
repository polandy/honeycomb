<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Copy\CopyJobService;
use OCA\Honeycomb\Service\Copy\CopyPlanner;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/**
 * *Copy…*: the probe, and the user's copy jobs the job runner works on: start, list, status, Stop and Undo (MOVE-006, ADR 0112).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class CopyController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private CopyPlanner $planner,
		private CopyJobService $jobs,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Whether the target is writable, has room and holds the names already (MOVE-006.1).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/copy/plan')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function plan(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->planner->plan($user, $this->param('target'), $this->param('what'), $this->param('pictures'))));
	}

	/**
	 * Starts a copy job the job runner carries on with the page closed (MOVE-006.5).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/copy/jobs')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function start(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->jobs->start($user, $this->param('target'), $this->param('what'), $this->param('conflict'), $this->param('writeDecisions'), $this->param('permanent'), $this->param('pictures'))));
	}

	/**
	 * The user's newest copy jobs, so a reopened page finds them (MOVE-006.20).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/copy/jobs')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function list(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['jobs' => $this->jobs->jobs($user)]));
	}

	/**
	 * One copy job of the user (MOVE-006.20).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/copy/jobs/{id}')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function status(int $id): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->jobs->status($user, $id)));
	}

	/**
	 * Stops the job after the photo in flight (MOVE-006.16).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/copy/jobs/{id}/stop')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function stop(int $id): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->jobs->stop($user, $id)));
	}

	/**
	 * Moves the files the job created to the trash bin (MOVE-006.17).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/copy/jobs/{id}/undo')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function undo(int $id): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->jobs->undo($user, $id)));
	}

	/** A field of the JSON body as sent, checked by the service. */
	private function param(string $name): mixed {
		return $this->request->getParam($name);
	}
}
