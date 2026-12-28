<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Service\Copy\CopyJobNotFoundException;
use OCA\Honeycomb\Service\Copy\CopyJobRunningException;
use OCA\Honeycomb\Service\Copy\QuotaExceededException;
use OCA\Honeycomb\Service\Download\NothingToDownloadException;
use OCA\Honeycomb\Service\Export\InvalidExportNameException;
use OCA\Honeycomb\Service\Export\NameOfRawException;
use OCA\Honeycomb\Service\Export\NoSpaceForExportException;
use OCA\Honeycomb\Service\Export\NotAJpegException;
use OCA\Honeycomb\Service\Export\UploadTooLargeException;
use OCA\Honeycomb\Service\Files\FolderExistsException;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Service\Image\ImageNotFoundException;
use OCA\Honeycomb\Service\Image\ImageNotReadableException;
use OCA\Honeycomb\Service\Listing\ListingTooLargeException;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Sidecar\SidecarRequestTooLargeException;
use OCA\Honeycomb\Service\Support\TurnTakenException;
use OCA\Honeycomb\Service\Trash\OrphanedTrashJobGoneException;
use OCA\Honeycomb\Service\Trash\OrphanedTrashJobRunningException;
use OCA\Honeycomb\Service\Trash\RejectsRunGoneException;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\OCS\OCSException;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Lock\LockedException;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/** Runs a route for the logged-in user and answers each known service failure, and an Immich failure with its code (IMMICH-001), with its status. */
final class ApiResponse {
	/** The error of each service or storage failure; any other failure is `internal`. */
	private const array ERRORS = [
		FolderNotFoundException::class => ApiError::FolderNotFound,
		ImageNotFoundException::class => ApiError::ImageNotFound,
		NothingToDownloadException::class => ApiError::ImageNotFound,
		FolderNotReadableException::class => ApiError::FolderNotReadable,
		ImageNotReadableException::class => ApiError::ImageNotReadable,
		ListingTooLargeException::class => ApiError::TooLarge,
		SidecarRequestTooLargeException::class => ApiError::TooLarge,
		TrashBinDisabledException::class => ApiError::TrashBinDisabled,
		OriginalsProtectedException::class => ApiError::Protected,
		OrphanedTrashJobRunningException::class => ApiError::JobRunning,
		CopyJobRunningException::class => ApiError::JobRunning,
		TurnTakenException::class => ApiError::Busy,
		CopyJobNotFoundException::class => ApiError::JobNotFound,
		RejectsRunGoneException::class => ApiError::JobNotFound,
		OrphanedTrashJobGoneException::class => ApiError::JobNotFound,
		QuotaExceededException::class => ApiError::Quota,
		NoSpaceForExportException::class => ApiError::Quota,
		UploadTooLargeException::class => ApiError::TooLarge,
		InvalidExportNameException::class => ApiError::Name,
		NotAJpegException::class => ApiError::NotAJpeg,
		NameOfRawException::class => ApiError::PairsWithRaw,
		FolderNotWritableException::class => ApiError::FolderNotWritable,
		FolderExistsException::class => ApiError::FolderExists,
		GenericFileException::class => ApiError::Storage,
		InvalidPathException::class => ApiError::Storage,
		StorageNotAvailableException::class => ApiError::Storage,
		NotPermittedException::class => ApiError::Storage,
		LockedException::class => ApiError::Storage,
	];

	/** Nextcloud's control-flow exceptions its middleware turns into the login, CSRF or OCS answer. */
	private const array PASS_THROUGH = [
		'OC\\AppFramework\\Middleware\\Security\\Exceptions\\SecurityException',
		OCSException::class,
	];

	/** The characters and length of the reference a user quotes. */
	private const string REFERENCE_CHARACTERS = '0123456789abcdef';
	private const int REFERENCE_LENGTH = 8;

	public function __construct(
		private IUserSession $userSession,
		private LoggerInterface $logger,
		private ISecureRandom $random,
		private IRequest $request,
	) {
	}

	/**
	 * The handler's answer for the user; the status of a known failure, 401 without a user, or 500 `{"error": "internal", "ref"}` for an unknown one, with the body `{"error": code}`.
	 * @param \Closure(IUser): Response<*, *> $handle
	 * @return Response<*, *>
	 */
	public function forUser(\Closure $handle): Response {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return ApiError::Unauthorized->response();
		}
		try {
			return $handle($user);
		} catch (ImmichException $failure) {
			return $this->immichResponse($failure);
		} catch (InvalidRequestException $refused) {
			return ApiError::Request->response(['reason' => $refused->reason->value, ...($refused->fileId === null ? [] : ['fileId' => $refused->fileId])]);
		} catch (\Throwable $failure) {
			return $this->errorOf($failure);
		}
	}

	/**
	 * The body is `{"error": code}`, with the missing `scope` for a 403.
	 *
	 * @return Response<*, *>
	 */
	private function immichResponse(ImmichException $failure): Response {
		$body = ['error' => $failure->error->value];
		if ($failure->scope !== null) {
			$body['scope'] = $failure->scope;
		}
		return new JSONResponse($body, $failure->error->status());
	}

	/**
	 * The answer of a known failure; Nextcloud's control flow is rethrown, anything else is `internal`.
	 *
	 * @return Response<*, *>
	 */
	private function errorOf(\Throwable $failure): Response {
		foreach (self::PASS_THROUGH as $class) {
			if ($failure instanceof $class) {
				throw $failure;
			}
		}
		foreach (self::ERRORS as $class => $error) {
			if ($failure instanceof $class) {
				if ($error === ApiError::Storage) {
					$this->logger->error('A route failed in the storage', ['exception' => $failure]);
				}
				return $error->response();
			}
		}
		return $this->internalResponse($failure);
	}

	/**
	 * Logs the failure under a fresh reference and answers only the code and the reference.
	 *
	 * @return Response<*, *>
	 */
	private function internalResponse(\Throwable $failure): Response {
		$reference = $this->random->generate(self::REFERENCE_LENGTH, self::REFERENCE_CHARACTERS);
		try {
			$this->logger->error('A route failed unexpectedly', ['exception' => $failure, 'route' => $this->request->getParam('_route'), 'ref' => $reference]);
		} catch (\Throwable) {
			// The answer matters more than the line; nothing else can report a failing logger.
		}
		return ApiError::Internal->response(['ref' => $reference]);
	}
}
