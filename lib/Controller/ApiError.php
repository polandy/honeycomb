<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCP\AppFramework\Http;
use OCP\AppFramework\Http\JSONResponse;

/**
 * Why a route failed; the values are the wire form of the error code (APP-004).
 * @psalm-type ErrorStatus = 400|401|403|404|409|413|500|507
 */
enum ApiError: string {
	case Unauthorized = 'unauthorized';
	case Request = 'request';
	case FolderNotFound = 'folder-not-found';
	case ImageNotFound = 'image-not-found';
	case FolderNotReadable = 'folder-not-readable';
	case ImageNotReadable = 'image-not-readable';
	case TrashBinDisabled = 'trash-bin-disabled';
	case FolderNotWritable = 'folder-not-writable';
	case FolderExists = 'folder-exists';
	case Storage = 'storage';
	case TooLarge = 'too-large';
	case Protected = 'protected';
	case JobRunning = 'job-running';
	case JobNotFound = 'job-not-found';
	case Busy = 'busy';
	case Quota = 'quota';
	case Name = 'name';
	case NotAJpeg = 'not-a-jpeg';
	case PairsWithRaw = 'pairs-with-raw';
	case Internal = 'internal';

	/**
	 * The HTTP status the route answers with.
	 * @return ErrorStatus
	 */
	public function status(): int {
		return match ($this) {
			self::Unauthorized => Http::STATUS_UNAUTHORIZED,
			self::Request, self::Name, self::NotAJpeg => Http::STATUS_BAD_REQUEST,
			self::FolderNotFound, self::ImageNotFound, self::JobNotFound => Http::STATUS_NOT_FOUND,
			self::FolderNotReadable, self::ImageNotReadable, self::FolderNotWritable, self::Protected => Http::STATUS_FORBIDDEN,
			self::TrashBinDisabled, self::FolderExists, self::JobRunning, self::Busy, self::PairsWithRaw => Http::STATUS_CONFLICT,
			self::TooLarge => Http::STATUS_REQUEST_ENTITY_TOO_LARGE,
			self::Quota => Http::STATUS_INSUFFICIENT_STORAGE,
			self::Storage, self::Internal => Http::STATUS_INTERNAL_SERVER_ERROR,
		};
	}

	/**
	 * The answer: the status and the body `{"error": code}` plus the route's own fields.
	 * @param array<string, string|int> $fields
	 * @return JSONResponse<ErrorStatus, array<string, string|int>, array<string, mixed>>
	 */
	public function response(array $fields = []): JSONResponse {
		return new JSONResponse(['error' => $this->value, ...$fields], $this->status());
	}
}
