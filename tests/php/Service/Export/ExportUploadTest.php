<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Export;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Export\ExportUpload;
use OCA\Honeycomb\Service\Export\UploadTooLargeException;
use OCP\Files\GenericFileException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ExportUploadTest extends TestCase {
	private const string LIMIT = '8M';
	private const int LIMIT_BYTES = 8 * 1024 * 1024;

	public function testACompleteUploadIsItsTemporaryFile(): void {
		$this->assertSame('/tmp/php1', ExportUpload::path(['error' => UPLOAD_ERR_OK, 'tmp_name' => '/tmp/php1'], '100', self::LIMIT));
	}

	/** @return array<string, array{mixed, string, string, class-string<\Throwable>}> */
	public static function failures(): array {
		return [
			'above upload_max_filesize' => [['error' => UPLOAD_ERR_INI_SIZE, 'tmp_name' => ''], '100', self::LIMIT, UploadTooLargeException::class],
			'above the form\'s limit' => [['error' => UPLOAD_ERR_FORM_SIZE, 'tmp_name' => ''], '100', self::LIMIT, UploadTooLargeException::class],
			'cut off' => [['error' => UPLOAD_ERR_PARTIAL, 'tmp_name' => '/tmp/php1'], '100', self::LIMIT, InvalidRequestException::class],
			'no file' => [['error' => UPLOAD_ERR_NO_FILE, 'tmp_name' => ''], '100', self::LIMIT, InvalidRequestException::class],
			'several files' => [['error' => [UPLOAD_ERR_OK], 'tmp_name' => ['/tmp/php1']], '100', self::LIMIT, InvalidRequestException::class],
			'no temporary name' => [['error' => UPLOAD_ERR_OK, 'tmp_name' => ''], '100', self::LIMIT, InvalidRequestException::class],
			'no temporary folder' => [['error' => UPLOAD_ERR_NO_TMP_DIR, 'tmp_name' => ''], '100', self::LIMIT, GenericFileException::class],
			'a full disk' => [['error' => UPLOAD_ERR_CANT_WRITE, 'tmp_name' => ''], '100', self::LIMIT, GenericFileException::class],
			'stopped by an extension of PHP' => [['error' => UPLOAD_ERR_EXTENSION, 'tmp_name' => ''], '100', self::LIMIT, GenericFileException::class],
			'an empty body above post_max_size' => [null, (string)(self::LIMIT_BYTES + 1), self::LIMIT, UploadTooLargeException::class],
			'an empty body of exactly post_max_size' => [null, (string)self::LIMIT_BYTES, self::LIMIT, InvalidRequestException::class],
			'an empty body' => [null, '0', self::LIMIT, InvalidRequestException::class],
			'an empty body of unknown length' => [null, '', self::LIMIT, InvalidRequestException::class],
			'an empty body without a limit' => [null, '99999999999', '0', InvalidRequestException::class],
		];
	}

	/**
	 * @param class-string<\Throwable> $failure
	 */
	// spec: EDIT-008.12, EDIT-008.14
	#[DataProvider('failures')]
	public function testEachFailedUploadHasItsError(mixed $upload, string $length, string $limit, string $failure): void {
		$this->expectException($failure);

		ExportUpload::path($upload, $length, $limit);
	}
}
