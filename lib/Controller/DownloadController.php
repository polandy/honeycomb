<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Download\DownloadPlanner;
use OCA\Honeycomb\Service\Download\DownloadTickets;
use OCA\Honeycomb\Service\Download\FileChunks;
use OCA\Honeycomb\Service\Download\NothingToDownloadException;
use OCA\Honeycomb\Service\Download\TicketState;
use OCA\Honeycomb\Service\Download\ZipStream;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\Attribute\UseSession;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Http\StreamTraversableResponse;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\NotPermittedException;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class DownloadController extends Controller {
	private const string ZIP_TYPE = 'application/zip';
	/** Anything a quoted header value cannot hold safely becomes this in the ASCII fallback name. */
	private const string FALLBACK_CHARACTER = '_';
	private const string TICKET_PATTERN = '[A-Za-z0-9]+';

	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private DownloadPlanner $planner,
		private ZipStream $zip,
		private ITimeFactory $time,
		private DownloadTickets $tickets,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Counts what a download of `$pictures` would send and leave out, without opening a file, and hands out its ticket (DOWNLOAD-001.5, .18).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UseSession]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/download/check')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function check(mixed $pictures = null): Response {
		return $this->api->forUser(function (IUser $user) use ($pictures): Response {
			$plan = $this->planner->plan($user, $pictures);
			$ticket = $this->tickets->issue($user->getUID(), $pictures);
			return new JSONResponse(['pictures' => count($plan->pictures), 'files' => count($plan->files()), 'skipped' => $plan->skipped, 'bytes' => $plan->bytes(), 'ticket' => $ticket]);
		});
	}

	/**
	 * Sends the ticket's one readable file as itself, or several as one streamed ZIP; anything else answers 204, so the page stays (ADR 0094, ADR 0109).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[UseSession]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/download/{ticket}', requirements: ['ticket' => self::TICKET_PATTERN])]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function download(string $ticket): Response {
		$response = $this->api->forUser(fn (IUser $user): Response => $this->ticketed($user, $ticket));
		return $response->getStatus() === Http::STATUS_OK ? $response : new Response(Http::STATUS_NO_CONTENT);
	}

	/**
	 * Where the ticket's download stands, so the page says "started" only once the server sends it (DOWNLOAD-001.18).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/download/{ticket}/state', requirements: ['ticket' => self::TICKET_PATTERN])]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function state(string $ticket): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['state' => $this->tickets->state($user->getUID(), $ticket)->value]));
	}

	/**
	 * The download of a fresh ticket, its outcome recorded; a used or stale ticket gets nothing.
	 *
	 * @return Response<*, *>
	 */
	private function ticketed(IUser $user, string $ticket): Response {
		$uid = $user->getUID();
		$pictures = $this->tickets->take($uid, $ticket);
		if ($pictures === null) {
			return new Response(Http::STATUS_NO_CONTENT);
		}
		try {
			$response = $this->send($user, $pictures);
		} catch (NothingToDownloadException $unreadable) {
			$this->tickets->settle($uid, $ticket, TicketState::Unreadable);
			throw $unreadable;
		} catch (\Throwable $failure) {
			$this->tickets->settle($uid, $ticket, TicketState::Failed);
			throw $failure;
		}
		$this->tickets->settle($uid, $ticket, TicketState::Started);
		return $response;
	}

	/**
	 * The one readable file of `$pictures` as itself, or several as one streamed ZIP.
	 *
	 * @return Response<*, *>
	 */
	private function send(IUser $user, mixed $pictures): Response {
		$plan = $this->planner->plan($user, $pictures);
		$files = $plan->files();
		if (count($files) === 1) {
			return self::single($files[0]);
		}
		$now = $this->time->getTime();
		$name = sprintf('honeycomb-%d-photos-%s.zip', count($plan->pictures), gmdate('Y-m-d', $now));
		return self::attachment(new StreamTraversableResponse($this->zip->write($plan->entries(), $now)), $name, self::ZIP_TYPE);
	}

	/** The header that saves the answer as `$name`, with an ASCII fallback and the UTF-8 name (RFC 6266). */
	public static function disposition(string $name): string {
		$fallback = (string)preg_replace('/[^\x20-\x7E]|["\\\\]/u', self::FALLBACK_CHARACTER, $name);
		return "attachment; filename=\"$fallback\"; filename*=UTF-8''" . rawurlencode($name);
	}

	/**
	 * The file opened now, so a failure is still an error answer, and streamed in chunks.
	 *
	 * @return Response<*, *>
	 */
	private static function single(File $file): Response {
		$handle = $file->fopen('rb');
		if (!is_resource($handle)) {
			throw new NotPermittedException('The file could not be opened');
		}
		$chunks = (static function () use ($handle): \Generator {
			try {
				yield from FileChunks::read($handle);
			} finally {
				fclose($handle);
			}
		})();
		$response = self::attachment(new StreamTraversableResponse($chunks), $file->getName(), $file->getMimetype());
		$response->addHeader('Content-Length', (string)$file->getSize());
		return $response;
	}

	/**
	 * @param Response<*, *> $response
	 * @return Response<*, *>
	 */
	private static function attachment(Response $response, string $name, string $type): Response {
		$response->addHeader('Content-Disposition', self::disposition($name));
		$response->addHeader('Content-Type', $type);
		return $response;
	}
}
