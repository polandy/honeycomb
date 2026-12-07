<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Move\MoveRequest;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class MoveRequestTest extends TestCase {
	/** @return array{fileId: int, etag: string, path: string} */
	private static function to(int $fileId, string $path): array {
		return ['fileId' => $fileId, 'etag' => "etag-$fileId", 'path' => $path];
	}

	/** @return array<string, array{array<array-key, mixed>}> */
	public static function malformedRequests(): array {
		$file = self::to(1, '/Out/X.RAF');
		return [
			'no list' => [['a' => [$file]]],
			'a picture that is no list' => [[$file]],
			'an empty picture' => [[[]]],
			'a file that is no object' => [[[1]]],
			'a file id that is no positive integer' => [[[['fileId' => 0] + $file]]],
			'a file id as a string' => [[[['fileId' => '1'] + $file]]],
			'a missing ETag' => [[[['fileId' => 1, 'path' => '/Out/X.RAF']]]],
			'an empty ETag' => [[[['etag' => ''] + $file]]],
			'a missing path' => [[[['fileId' => 1, 'etag' => 'etag-1']]]],
			'a relative path' => [[[['path' => 'Out/X.RAF'] + $file]]],
			'an empty segment' => [[[['path' => '/Out//X.RAF'] + $file]]],
			'a trailing slash' => [[[['path' => '/Out/'] + $file]]],
			'the root' => [[[['path' => '/'] + $file]]],
			'a dot segment' => [[[['path' => '/Out/./X.RAF'] + $file]]],
			'a dot-dot segment' => [[[['path' => '/Out/../../bob/X.RAF'] + $file]]],
			'a backslash' => [[[['path' => '/Out\\X.RAF'] + $file]]],
			'a NUL' => [[[['path' => "/Out/X.RAF\0"] + $file]]],
			'a replace that is no object' => [[[['replace' => 9] + $file]]],
			'a replace without ETag' => [[[['replace' => ['fileId' => 9]] + $file]]],
			'a permanent that is no boolean' => [[[['replace' => ['fileId' => 9, 'etag' => 'etag-9', 'permanent' => 1]] + $file]]],
			'a replace of a file of the request' => [[[$file, self::to(2, '/Out/X.JPG') + ['replace' => ['fileId' => 1, 'etag' => 'etag-1']]]]],
			'a file id in two pictures' => [[[$file], [$file]]],
			'a target path twice, in another case' => [[[$file], [self::to(2, '/out/x.raf')]]],
			'more files than the limit' => [[array_map(static fn (int $id): array => self::to($id, "/Out/$id.JPG"), range(1, 501))]],
		];
	}

	// spec: MOVE-002.8, MOVE-002.13
	#[DataProvider('malformedRequests')]
	public function testAMalformedRequestIsRefusedWhole(array $pictures): void {
		$this->expectException(InvalidRequestException::class);

		MoveRequest::pictures($pictures);
	}

	// spec: MOVE-002.8
	public function testTheLimitItselfIsAccepted(): void {
		$request = [array_map(static fn (int $id): array => self::to($id, "/Out/$id.JPG"), range(1, 500))];

		$this->assertCount(500, MoveRequest::pictures($request)[0]);
	}

	// spec: APP-004.10
	public function testAFilePathAndAFolderPathFollowTheOnePathRule(): void {
		foreach (['/a/../b', "/a\nb", '/a//b'] as $path) {
			try {
				MoveRequest::pictures([[['fileId' => 1, 'etag' => 'etag-1', 'path' => $path]]]);
				$this->fail("file path $path accepted");
			} catch (InvalidRequestException $e) {
				$this->assertSame(Reason::BadPath, $e->reason);
			}
			try {
				MoveRequest::folders([$path]);
				$this->fail("folder path $path accepted");
			} catch (InvalidRequestException $e) {
				$this->assertSame(Reason::BadPath, $e->reason);
			}
		}
	}
}
