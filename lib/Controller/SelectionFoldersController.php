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
use OCA\Honeycomb\SelectionFolders\PhotoPlaces;
use OCA\Honeycomb\SelectionFolders\ReadAhead;
use OCA\Honeycomb\SelectionFolders\ScanNotFoundException;
use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\SelectionFolders\ScanStartingException;
use OCA\Honeycomb\SelectionFolders\TagRunNotFoundException;
use OCA\Honeycomb\SelectionFolders\TagRunService;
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
 * The endpoints of the temporary selection-folders tool: candidates, the scan and the user's choices (SELFOLDERS-001 to 006, ADR 0104, 0107).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class SelectionFoldersController extends Controller {
	private const string SCAN_NOT_FOUND = 'scan-not-found';
	private const string SCAN_STARTING = 'scan-starting';
	private const string RUN_NOT_FOUND = 'tag-run-not-found';
	private const string NOT_EMPTY = 'notEmpty';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private ScanService $scans,
		private ScanRuns $runs,
		private CandidateFolders $candidates,
		private TagRunService $tagRuns,
		private CopyTrashService $copies,
		private FolderTrashService $folders,
		private ReadAhead $ahead,
		private PhotoPlaces $places,
	) {
		parent::__construct($appName, $request);
	}

	/** The candidate folders below the library roots (SELFOLDERS-001.2). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/candidates')]
	public function candidates(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['folders' => $this->candidates->candidates($user)]));
	}

	/** How far the reading ahead is, `{readAhead: null}` once it is complete or without a candidate (SELFOLDERS-002.34). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/read-ahead')]
	public function readAhead(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['readAhead' => $this->ahead->progress($user)]));
	}

	/** A folder the user adds (SELFOLDERS-001.3). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/folder')]
	public function folder(string $path = ''): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->candidates->folder($user, $path)));
	}

	/** Starts a scan of 1 to 200 folders, or answers the run that is on (SELFOLDERS-002 *Chunks*). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function start(mixed $folders = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->start($user, $folders)));
	}

	/** Works on the scan for one chunk, unless another worker does. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function run(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->run($user, $scanId)));
	}

	/** Pauses the scan after the chunk in flight (SELFOLDERS-002.15). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/pause')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function pause(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->pause($user, $scanId)));
	}

	/** Lets a paused or failed scan go on (SELFOLDERS-002.15, 002.38). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/resume')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function resume(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->resume($user, $scanId)));
	}

	/** Stops the scan after the chunk in flight. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/stop')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function stop(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->runs->stop($user, $scanId)));
	}

	/** The user's scan run, on or not dismissed yet, `{scan: null}` without one (SELFOLDERS-002.16). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/scans/run')]
	public function currentRun(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['scan' => $this->runs->current($user)]));
	}

	/** Forgets the ended scan run on every device (SELFOLDERS-002.41). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'DELETE', url: '/api/v1/selection-folders/scans/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function dismissRun(): Response {
		return $this->api->forUser(function (IUser $user): Response {
			$this->runs->dismiss($user);
			return new JSONResponse([]);
		});
	}

	/** The last scan with the facts of every copy. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/scans/latest')]
	public function latest(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->runs->latest($user)));
	}

	/** *Exclude* and *Not a copy* of one copy (SELFOLDERS-003.7, 003.8). */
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

	/** A folder's tick, trip and kind (SELFOLDERS-003.3, 003.10, 003.13). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/selection-folders/folders/{folderId}')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function setFolder(int $folderId, mixed $included = null, mixed $trip = null, mixed $kind = null): Response {
		$changes = array_filter(['included' => $included, 'trip' => $trip, 'kind' => $kind], static fn (mixed $value): bool => $value !== null);
		return $this->api->forUser(function (IUser $user) use ($folderId, $changes): Response {
			$this->scans->setFolder($user, $folderId, $changes);
			return new JSONResponse([]);
		});
	}

	/** Starts a tag run over folders of the last scan (SELFOLDERS-004). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function startTagRun(mixed $folders = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->tagRuns->start($user, $folders)));
	}

	/** The user's latest tag run with the open entries of every run, `{run: null}` without one (ADR 0130). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/tag-runs/latest')]
	public function latestTagRun(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['run' => $this->tagRuns->latest($user)]));
	}

	/** A tag run with its log entries. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/tag-runs/{runId}')]
	public function tagRun(string $runId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::runAnswer(fn (): array => $this->tagRuns->get($user, $runId)));
	}

	/** Records the tags a chunk adds, before they are written (ADR 0107). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/{runId}/log')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function logTagRun(string $runId, mixed $entries = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::runAnswer(fn (): array => $this->tagRuns->log($user, $runId, $entries)));
	}

	/** Marks the log entries of files removed, after their tags were taken off. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/tag-runs/{runId}/removed')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function removedTagRun(string $runId, mixed $fileIds = null, mixed $folders = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::runAnswer(fn (): array => $this->tagRuns->removed($user, $runId, $fileIds, $folders)));
	}

	/** Where the photos lie now, by file id; a photo that is gone is left out (SELFOLDERS-004.13). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/places')]
	public function places(mixed $fileIds = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['places' => $this->places->of($user, $fileIds)]));
	}

	/** Step 2: re-checks each pair and moves the copies that pass to the trash bin (SELFOLDERS-005). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/trash')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function trash(mixed $pairs = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->copies->trash($user, $pairs)));
	}

	/** The scanned folders that hold nothing right now, hidden files included (SELFOLDERS-006.7). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/folders/empty')]
	public function emptyFolders(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['folderIds' => $this->folders->empty($user)]));
	}

	/** *Remove empty folder…*: moves one empty scanned folder to the trash bin (SELFOLDERS-006.8). */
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

	/** @param \Closure(): array<string, mixed> $answer */
	private static function runAnswer(\Closure $answer): Response {
		try {
			return new JSONResponse($answer());
		} catch (TagRunNotFoundException) {
			return new JSONResponse(['error' => self::RUN_NOT_FOUND], Http::STATUS_NOT_FOUND);
		}
	}

	/** @param \Closure(): array<string, mixed> $answer */
	private static function scanAnswer(\Closure $answer): Response {
		try {
			return new JSONResponse($answer());
		} catch (ScanNotFoundException) {
			return new JSONResponse(['error' => self::SCAN_NOT_FOUND], Http::STATUS_NOT_FOUND);
		} catch (ScanStartingException) {
			return new JSONResponse(['error' => self::SCAN_STARTING], Http::STATUS_CONFLICT);
		}
	}
}
