<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ScanOnException;
use OCA\Honeycomb\SelectionFolders\TagRunNotFoundException;
use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\SelectionFolders\TagRunService;
use OCA\Honeycomb\SelectionFolders\TagRunStartingException;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/**
 * The endpoints of step 1 and *Remove these tags* of the temporary selection-folders tool (SELFOLDERS-004, ADR 0134).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class SelectionFolderTagsController extends Controller {
	private const string RUN_NOT_FOUND = 'tag-run-not-found';
	private const string RUN_STARTING = 'tag-run-starting';
	private const string SCAN_ON = 'scan-on';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private TagRunService $log,
		private TagRuns $runs,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Starts step 1 over the targets, or answers the run that is on.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function start(mixed $folders = null, mixed $targets = null): Response {
		return $this->answer(fn (IUser $user): array => $this->runs->start($user, $folders, $targets));
	}

	/**
	 * Starts *Remove these tags* over the folders, or answers the run that is on (SELFOLDERS-004.7).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/removal')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function remove(mixed $folders = null): Response {
		return $this->answer(fn (IUser $user): array => $this->runs->remove($user, $folders));
	}

	/**
	 * Works on the run for one chunk, unless another worker does.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/{runId}/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function run(string $runId): Response {
		return $this->answer(fn (IUser $user): array => $this->runs->run($user, $runId));
	}

	/**
	 * Pauses the run after the chunk in flight.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/{runId}/pause')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function pause(string $runId): Response {
		return $this->answer(fn (IUser $user): array => $this->runs->ask($user, $runId, RunState::Paused));
	}

	/**
	 * Lets a paused or failed run go on.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/{runId}/resume')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function resume(string $runId): Response {
		return $this->answer(fn (IUser $user): array => $this->runs->resume($user, $runId));
	}

	/**
	 * Stops the run after the chunk in flight.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/{runId}/stop')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function stop(string $runId): Response {
		return $this->answer(fn (IUser $user): array => $this->runs->ask($user, $runId, RunState::Stopped));
	}

	/**
	 * Tries the failed photos of an ended run again.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/{runId}/retry')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function retry(string $runId): Response {
		return $this->answer(fn (IUser $user): array => $this->runs->retry($user, $runId));
	}

	/**
	 * The user's tag run, on or not dismissed yet, `{run: null}` without one.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/tag-runs/run')]
	public function current(): Response {
		return $this->answer(fn (IUser $user): array => ['run' => $this->runs->current($user)]);
	}

	/**
	 * Forgets the ended tag run on every device.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'DELETE', url: '/api/v1/selection-folders/tag-runs/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function dismiss(): Response {
		return $this->answer(function (IUser $user): array {
			$this->runs->dismiss($user);
			return [];
		});
	}

	/**
	 * The user's latest tag run with the open entries of every run, `{run: null}` without one (ADR 0130).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/tag-runs/latest')]
	public function latest(): Response {
		return $this->answer(fn (IUser $user): array => ['run' => $this->log->latest($user)]);
	}

	/**
	 * @param \Closure(IUser): array<string, mixed> $answer
	 * @return Response<*, *>
	 */
	private function answer(\Closure $answer): Response {
		return $this->api->forUser(static function (IUser $user) use ($answer): Response {
			try {
				return new JSONResponse($answer($user));
			} catch (TagRunNotFoundException) {
				return new JSONResponse(['error' => self::RUN_NOT_FOUND], Http::STATUS_NOT_FOUND);
			} catch (TagRunStartingException) {
				return new JSONResponse(['error' => self::RUN_STARTING], Http::STATUS_CONFLICT);
			} catch (ScanOnException) {
				return new JSONResponse(['error' => self::SCAN_ON], Http::STATUS_CONFLICT);
			}
		});
	}
}
