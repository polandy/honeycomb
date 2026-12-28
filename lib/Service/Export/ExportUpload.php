<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCP\Files\GenericFileException;

/** The uploaded file of an export request as PHP received it. */
final class ExportUpload {
	/**
	 * The path of the upload's temporary file.
	 * @param mixed $upload the file's entry in the request, null without one
	 * @param string $contentLength the request's `Content-Length`
	 * @param string $postLimit PHP's `post_max_size`; above it PHP hands on an empty request
	 * @throws UploadTooLargeException for an upload above PHP's limits
	 * @throws InvalidRequestException for no upload or one that was cut off
	 * @throws GenericFileException when the server could not keep it
	 */
	public static function path(mixed $upload, string $contentLength, string $postLimit): string {
		if (!is_array($upload)) {
			$limit = $postLimit === '' ? 0 : ini_parse_quantity($postLimit);
			throw $limit > 0 && (int)$contentLength > $limit
				? new UploadTooLargeException('The request is larger than post_max_size')
				: InvalidRequestException::because(Reason::BadValue, 'no file');
		}
		$path = is_string($upload['tmp_name'] ?? null) ? $upload['tmp_name'] : '';
		return match ($upload['error'] ?? null) {
			UPLOAD_ERR_OK => $path !== '' ? $path : throw InvalidRequestException::because(Reason::BadValue, 'no file'),
			UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => throw new UploadTooLargeException('The copy is larger than upload_max_filesize'),
			UPLOAD_ERR_NO_TMP_DIR, UPLOAD_ERR_CANT_WRITE, UPLOAD_ERR_EXTENSION => throw new GenericFileException('The server could not keep the upload'),
			default => throw InvalidRequestException::because(Reason::BadValue, 'the upload is not complete'),
		};
	}
}
