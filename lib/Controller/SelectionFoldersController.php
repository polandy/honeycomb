<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\SelectionFolders\CandidateFolders;
use OCA\Honeycomb\SelectionFolders\CopyTrashService;
use OCA\Honeycomb\SelectionFolders\FolderNotEmptyException;
use OCA\Honeycomb\SelectionFolders\FolderNotTrashedException;
use OCA\Honeycomb\SelectionFolders\FolderTrashService;
use OCA\Honeycomb\SelectionFolders\ReadAhead;
use OCA\Honeycomb\SelectionFolders\ScanNotFoundException;
use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\SelectionFolders\ScanStartingException;
use OCA\Honeycomb\SelectionFolders\TagRunOnException;
use OCA\Honeycomb\SelectionFolders\TagRuns;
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
 * The endpoints of the temporary selection-folders tool: candidates, the scan, the user's choices and step 2 (SELFOLDERS-001 to 006, ADR 0104); the tag runs are in `SelectionFolderTagsController`.
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class SelectionFoldersController extends Controller {
	private const string SCAN_NOT_FOUND = 'scan-not-found';
	private const string SCAN_STARTING = 'scan-starting';
	private const string TAG_RUN_ON = 'tag-run-on';
	private const string NOT_EMPTY = 'notEmpty';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private ScanService $scans,
		private ScanRuns $runs,
		private CandidateFolders $candidates,
		private TagRuns $tagRuns,
		private CopyTrashService $copies,
		private FolderTrashService $folders,
		private ReadAhead $ahead,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The candidate folders below the library roots (SELFOLDERS-001.2).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/candidates')]
	public function candidates(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['folders' => $this->candidates->candidates($user)]));
	}

	/**
	 * How far the reading ahead is, `{readAhead: null}` once it is complete or without a candidate (SELFOLDERS-002.34).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/read-ahead')]
	public function readAhead(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['readAhead' => $this->ahead->progress($user)]));
	}

	/**
	 * A folder the user adds (SELFOLDERS-001.3).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/folder')]
	public function folder(string $path = ''): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->candidates->folder($user, $path)));
	}

	/**
	 * Starts a scan of 1 to 200 folders, or answers the run that is on (SELFOLDERS-002 *Chunks*).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function start(mixed $folders = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->start($user, $folders)));
	}

	/**
	 * Works on the scan for one chunk, unless another worker does.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function run(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->run($user, $scanId)));
	}

	/**
	 * Pauses the scan after the chunk in flight (SELFOLDERS-002.15).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/pause')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function pause(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->pause($user, $scanId)));
	}

	/**
	 * Lets a paused or failed scan go on (SELFOLDERS-002.15, 002.39).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/resume')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function resume(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->resume($user, $scanId)));
	}

	/**
	 * Stops the scan after the chunk in flight.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/stop')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function stop(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->stop($user, $scanId)));
	}

	/**
	 * The user's scan run, on or not dismissed yet, `{scan: null}` without one (SELFOLDERS-002.16).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/scans/run')]
	public function currentRun(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['scan' => $this->runs->current($user)]));
	}

	/**
	 * Forgets the ended scan run on every device (SELFOLDERS-002.42).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'DELETE', url: '/api/v1/selection-folders/scans/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function dismissRun(): Response {
		return $this->api->forUser(function (IUser $user): Response {
			$this->runs->dismiss($user);
			return new JSONResponse([]);
		});
	}

	/**
	 * The last scan with the facts of every copy.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/scans/latest')]
	public function latest(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->runs->latest($user)));
	}

	/**
	 * *Exclude* and *Not a copy* of one copy (SELFOLDERS-003.7, 003.8).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/selection-folders/pairs/{copyId}')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function setPair(int $copyId, mixed $excluded = null, mixed $notACopy = null): Response {
		$flags = array_filter(['excluded' => $excluded, 'notACopy' => $notACopy], static fn (mixed $value): bool => $value !== null);
		return $this->api->forUser(function (IUser $user) use ($copyId, $flags): Response {
			$this->scans->setPair($user, $copyId, $flags);
			return new JSONResponse([]);
		});
	}

	/**
	 * A folder's tick, trip and kind (SELFOLDERS-003.3, 003.10, 003.13).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/selection-folders/folders/{folderId}')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function setFolder(int $folderId, mixed $included = null, mixed $trip = null, mixed $kind = null): Response {
		$changes = array_filter(['included' => $included, 'trip' => $trip, 'kind' => $kind], static fn (mixed $value): bool => $value !== null);
		return $this->api->forUser(function (IUser $user) use ($folderId, $changes): Response {
			return self::scanAnswer(function () use ($user, $folderId, $changes): array {
				$this->tagRuns->setFolder($user, $this->scans, $folderId, $changes);
				return [];
			});
		});
	}

	/**
	 * Step 2: re-checks each pair and moves the copies that pass to the trash bin (SELFOLDERS-005).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/trash')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function trash(mixed $pairs = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->copies->trash($user, $pairs)));
	}

	/**
	 * The scanned folders that hold nothing right now, hidden files included (SELFOLDERS-006.7).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/folders/empty')]
	public function emptyFolders(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['folderIds' => $this->folders->empty($user)]));
	}

	/**
	 * *Remove empty folder…*: moves one empty scanned folder to the trash bin (SELFOLDERS-006.8).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/folders/{folderId}/trash')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function trashFolder(int $folderId): Response {
		return $this->api->forUser(function (IUser $user) use ($folderId): Response {
			try {
				return new JSONResponse($this->folders->trash($user, $folderId));
			} catch (FolderNotEmptyException) {
				return new JSONResponse(['error' => self::NOT_EMPTY], Http::STATUS_CONFLICT);
			} catch (FolderNotTrashedException $failure) {
				return new JSONResponse(['error' => $failure->result->value], Http::STATUS_CONFLICT);
			}
		});
	}

	/**
	 * @param \Closure(): array<string, mixed> $answer
	 * @return Response<*, *>
	 */
	private static function scanAnswer(\Closure $answer): Response {
		try {
			return new JSONResponse($answer());
		} catch (ScanNotFoundException) {
			return new JSONResponse(['error' => self::SCAN_NOT_FOUND], Http::STATUS_NOT_FOUND);
		} catch (ScanStartingException) {
			return new JSONResponse(['error' => self::SCAN_STARTING], Http::STATUS_CONFLICT);
		} catch (TagRunOnException) {
			return new JSONResponse(['error' => self::TAG_RUN_ON], Http::STATUS_CONFLICT);
		}
	}
}
