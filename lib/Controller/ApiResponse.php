<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Service\Files\FolderExistsException;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Service\Image\ImageNotFoundException;
use OCA\Honeycomb\Service\Image\ImageNotReadableException;
use OCA\Honeycomb\Service\Listing\ListingTooLargeException;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Sidecar\SidecarRequestTooLargeException;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Runs a route for the logged-in user and answers each known service failure, and an Immich failure with its code (IMMICH-001), with its status. */
final class ApiResponse {
	/** The error of each service or storage failure; any other exception is a server error. */
	private const array ERRORS = [
		FolderNotFoundException::class => ApiError::FolderNotFound,
		ImageNotFoundException::class => ApiError::ImageNotFound,
		FolderNotReadableException::class => ApiError::FolderNotReadable,
		ImageNotReadableException::class => ApiError::ImageNotReadable,
		ListingTooLargeException::class => ApiError::TooLarge,
		SidecarRequestTooLargeException::class => ApiError::TooLarge,
		TrashBinDisabledException::class => ApiError::TrashBinDisabled,
		OriginalsProtectedException::class => ApiError::Protected,
		FolderNotWritableException::class => ApiError::FolderNotWritable,
		FolderExistsException::class => ApiError::FolderExists,
		GenericFileException::class => ApiError::Storage,
		InvalidPathException::class => ApiError::Storage,
		StorageNotAvailableException::class => ApiError::Storage,
		NotPermittedException::class => ApiError::Storage,
		LockedException::class => ApiError::Storage,
	];

	public function __construct(
		private IUserSession $userSession,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * The handler's answer for the user; the status of a known failure, or 401 without a user, with the body `{"error": code}`.
	 * @param \Closure(IUser): Response $handle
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
		} catch (\Exception $failure) {
			return $this->errorOf($failure)->response();
		}
	}

	/** The body is `{"error": code}`, with the missing `scope` for a 403. */
	private function immichResponse(ImmichException $failure): Response {
		$body = ['error' => $failure->error->value];
		if ($failure->scope !== null) {
			$body['scope'] = $failure->scope;
		}
		return new JSONResponse($body, $failure->error->status());
	}

	private function errorOf(\Exception $failure): ApiError {
		foreach (self::ERRORS as $class => $error) {
			if ($failure instanceof $class) {
				if ($error === ApiError::Storage) {
					$this->logger->error('A route failed in the storage', ['exception' => $failure]);
				}
				return $error;
			}
		}
		throw $failure;
	}
}
