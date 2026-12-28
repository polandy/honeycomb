<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Folder\CleanupRuns;
use OCA\Honeycomb\Service\Folder\FolderTrash;
use OCA\Honeycomb\Service\Trash\CleanupRestore;
use OCA\Honeycomb\Service\Trash\CleanupRunNotFoundException;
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
 * *Recent cleanups*, *Restore* of a run and *Remove empty folder…* after it (DUPLICATES-006, ADR 0122).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class DuplicateCleanupsController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private CleanupRuns $runs,
		private CleanupRestore $restore,
		private FolderTrash $folders,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The user's recent cleanup runs, newest first (DUPLICATES-006).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/duplicates/cleanups')]
	public function index(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['runs' => $this->runs->runs($user)]));
	}

	/**
	 * Brings the run's copies still in the trash bin back and counts them (DUPLICATES-006.18).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/duplicates/cleanups/{run}/restore')]
	public function restore(string $run): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::ofRun(fn (): array => $this->restore->restore($user, $run)));
	}

	/**
	 * The run's source folders that are empty now (DUPLICATES-006.20).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/duplicates/cleanups/{run}/empty')]
	public function empty(string $run): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::ofRun(fn (): array => ['folders' => $this->runs->emptyFolders($user, $run)]));
	}

	/**
	 * *Remove empty folder…*: moves one empty source folder of the run to the trash bin (DUPLICATES-006.21).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/duplicates/cleanups/{run}/folders/{folderId}/trash')]
	public function trashFolder(string $run, int $folderId): Response {
		return $this->api->forUser(function (IUser $user) use ($run, $folderId): Response {
			$refusal = $this->runs->refusal($user, $run, $folderId);
			if ($refusal !== null) {
				return new JSONResponse(['error' => $refusal], $refusal === CleanupRuns::NOT_FOUND ? Http::STATUS_NOT_FOUND : Http::STATUS_CONFLICT);
			}
			$answer = $this->folders->trash($user, $folderId);
			return new JSONResponse($answer->body(), $answer->outcome->status());
		});
	}

	/**
	 * @param \Closure(): array<string, mixed> $answer
	 * @return Response<*, *>
	 */
	private static function ofRun(\Closure $answer): Response {
		try {
			return new JSONResponse($answer());
		} catch (CleanupRunNotFoundException) {
			return new JSONResponse(['error' => CleanupRuns::NOT_FOUND], Http::STATUS_NOT_FOUND);
		}
	}
}
