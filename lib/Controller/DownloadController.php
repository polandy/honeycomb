<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Download\DownloadPlanner;
use OCA\Honeycomb\Service\Download\FileChunks;
use OCA\Honeycomb\Service\Download\ZipStream;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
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

	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private DownloadPlanner $planner,
		private ZipStream $zip,
		private ITimeFactory $time,
	) {
		parent::__construct($appName, $request);
	}

	/** Counts what a download of `$pictures` would send and leave out, without opening a file (DOWNLOAD-001.5). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/download/check')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function check(mixed $pictures = null): Response {
		return $this->api->forUser(function (IUser $user) use ($pictures): Response {
			$plan = $this->planner->plan($user, $pictures);
			return new JSONResponse(['pictures' => count($plan->pictures), 'files' => count($plan->files()), 'skipped' => $plan->skipped, 'bytes' => $plan->bytes()]);
		});
	}

	/** Sends the one readable file of `$pictures` as itself, or several as one streamed ZIP (ADR 0093). */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/download')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function download(string $pictures = ''): Response {
		return $this->api->forUser(function (IUser $user) use ($pictures): Response {
			$plan = $this->planner->plan($user, self::decoded($pictures));
			$files = $plan->files();
			if (count($files) === 1) {
				return self::single($files[0]);
			}
			$now = $this->time->getTime();
			$name = sprintf('honeycomb-%d-photos-%s.zip', count($plan->pictures), gmdate('Y-m-d', $now));
			return self::attachment(new StreamTraversableResponse($this->zip->write($plan->entries(), $now)), $name, self::ZIP_TYPE);
		});
	}

	/** The header that saves the answer as `$name`, with an ASCII fallback and the UTF-8 name (RFC 6266). */
	public static function disposition(string $name): string {
		$fallback = (string)preg_replace('/[^\x20-\x7E]|["\\\\]/u', self::FALLBACK_CHARACTER, $name);
		return "attachment; filename=\"$fallback\"; filename*=UTF-8''" . rawurlencode($name);
	}

	/** The file opened now, so a failure is still an error answer, and streamed in chunks. */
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

	private static function attachment(Response $response, string $name, string $type): Response {
		$response->addHeader('Content-Disposition', self::disposition($name));
		$response->addHeader('Content-Type', $type);
		return $response;
	}

	/** The form post carries the pictures as a JSON string. */
	private static function decoded(string $pictures): mixed {
		try {
			return json_decode($pictures, true, 4, JSON_THROW_ON_ERROR);
		} catch (\JsonException $malformed) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must be a JSON list', $malformed);
		}
	}
}
