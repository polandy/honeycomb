<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\SelectionFolders\CandidateFolders;
use OCA\Honeycomb\SelectionFolders\ScanNotFoundException;
use OCA\Honeycomb\SelectionFolders\ScanService;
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
 * The endpoints of the temporary selection-folders tool: candidates, the scan and the user's choices (SELFOLDERS-001 to 003, ADR 0104).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class SelectionFoldersController extends Controller {
	private const string SCAN_NOT_FOUND = 'scan-not-found';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private ScanService $scans,
		private CandidateFolders $candidates,
	) {
		parent::__construct($appName, $request);
	}

	/** The candidate folders below the library roots (SELFOLDERS-001.2). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/candidates')]
	public function candidates(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['folders' => $this->candidates->candidates($user)]));
	}

	/** A folder the user adds (SELFOLDERS-001.3). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/folder')]
	public function folder(string $path = ''): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->candidates->folder($user, $path)));
	}

	/** Starts a scan of 1 to 200 folders (SELFOLDERS-002 *Chunks*). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function start(mixed $folders = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->scans->start($user, $folders)));
	}

	/** Works on the scan for one chunk. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/run')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function run(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->scans->run($user, $scanId)));
	}

	/** Stops the scan between chunks. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/scans/{scanId}/stop')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function stop(string $scanId): Response {
		return $this->api->forUser(fn (IUser $user): Response => self::scanAnswer(fn (): array => $this->scans->stop($user, $scanId)));
	}

	/** The last scan with the facts of every copy. */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/selection-folders/scans/latest')]
	public function latest(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->scans->latest($user)));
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

	/** A folder's tick and trip (SELFOLDERS-003.3, 003.10). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/selection-folders/folders/{folderId}')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function setFolder(int $folderId, mixed $included = null, mixed $trip = null): Response {
		$changes = array_filter(['included' => $included, 'trip' => $trip], static fn (mixed $value): bool => $value !== null);
		return $this->api->forUser(function (IUser $user) use ($folderId, $changes): Response {
			$this->scans->setFolder($user, $folderId, $changes);
			return new JSONResponse([]);
		});
	}

	/** @param \Closure(): array<string, mixed> $answer */
	private static function scanAnswer(\Closure $answer): Response {
		try {
			return new JSONResponse($answer());
		} catch (ScanNotFoundException) {
			return new JSONResponse(['error' => self::SCAN_NOT_FOUND], Http::STATUS_NOT_FOUND);
		}
	}
}
