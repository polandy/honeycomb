<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\Controller\ApiResponse;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Image\ImageNotFoundException;
use OCA\Honeycomb\Service\Image\ImageNotReadableException;
use OCA\Honeycomb\Service\Listing\ListingTooLargeException;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ApiResponseTest extends TestCase {
	private FakeLogger $logger;

	#[\Override]
	protected function setUp(): void {
		$this->logger = new FakeLogger();
	}

	private function api(?IUser $user): ApiResponse {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($user);
		return new ApiResponse($session, $this->logger);
	}

	public function testAnswersWhatTheHandlerAnswersForTheUser(): void {
		$user = $this->createStub(IUser::class);
		$answer = new JSONResponse(['ok' => true]);

		$this->assertSame($answer, $this->api($user)->forUser(fn (IUser $given): Response => $given === $user ? $answer : new Response()));
	}

	// spec: APP-004.2
	public function testWithoutAUserTheHandlerNeverRuns(): void {
		$response = $this->api(null)->forUser(function (): never {
			$this->fail('The handler ran without a user.');
		});

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
		$this->assertSame(['error' => 'unauthorized'], json_decode($response->render(), true));
	}

	/** @return array<string, array{\Throwable, int, string}> */
	public static function failures(): array {
		return [
			'folder not found' => [new FolderNotFoundException(), Http::STATUS_NOT_FOUND, 'folder-not-found'],
			'image not found' => [new ImageNotFoundException(), Http::STATUS_NOT_FOUND, 'image-not-found'],
			'folder not readable' => [new FolderNotReadableException(), Http::STATUS_FORBIDDEN, 'folder-not-readable'],
			'image not readable' => [new ImageNotReadableException(), Http::STATUS_FORBIDDEN, 'image-not-readable'],
			'listing too large' => [new ListingTooLargeException(), Http::STATUS_REQUEST_ENTITY_TOO_LARGE, 'too-large'],
			'trash bin disabled' => [new TrashBinDisabledException(), Http::STATUS_CONFLICT, 'trash-bin-disabled'],
		];
	}

	// spec: APP-004.1
	#[DataProvider('failures')]
	public function testEachKnownFailureIsItsStatusWithItsErrorCode(\Throwable $failure, int $status, string $code): void {
		$response = $this->api($this->createStub(IUser::class))->forUser(function () use ($failure): Response {
			throw $failure;
		});

		$this->assertSame($status, $response->getStatus());
		$this->assertSame(['error' => $code], json_decode($response->render(), true));
	}

	// spec: APP-004.8
	public function testProtectedOriginalsAnswer403WithItsCode(): void {
		$response = $this->api($this->createStub(IUser::class))->forUser(function (): Response {
			throw new OriginalsProtectedException('The admin protects the originals');
		});

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame(['error' => 'protected'], json_decode($response->render(), true));
		$this->assertSame([], $this->logger->lines);
	}

	/** @return array<string, array{\Throwable}> */
	public static function storageFailures(): array {
		return [
			'generic file' => [new GenericFileException('disk')],
			'invalid path' => [new InvalidPathException('bad')],
			'storage not available' => [(new \ReflectionClass(StorageNotAvailableException::class))->newInstanceWithoutConstructor()],
			'not permitted' => [new NotPermittedException('quota')],
			'locked' => [new LockedException('/alice/files/a.jpg')],
		];
	}

	// spec: APP-004.7
	#[DataProvider('storageFailures')]
	public function testAStorageFailureAnswersItsCodeAndIsLoggedWithoutItsText(\Throwable $failure): void {
		$response = $this->api($this->createStub(IUser::class))->forUser(function () use ($failure): Response {
			throw $failure;
		});

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
		$this->assertSame(['error' => 'storage'], json_decode($response->render(), true));
		$this->assertCount(1, $this->logger->lines);
		$this->assertSame('error', $this->logger->lines[0]['level']);
	}

	/** @return array<string, array{Reason}> */
	public static function reasons(): array {
		return array_combine(array_map(static fn (Reason $reason): string => $reason->value, Reason::cases()), array_map(static fn (Reason $reason): array => [$reason], Reason::cases()));
	}

	// spec: APP-004.5
	#[DataProvider('reasons')]
	public function testAMalformedRequestAnswers400WithItsReason(Reason $reason): void {
		$response = $this->api($this->createStub(IUser::class))->forUser(function () use ($reason): Response {
			throw InvalidRequestException::because($reason, 'the detail stays in the log');
		});

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => $reason->value], json_decode($response->render(), true));
	}

	public function testAnUnknownFailureIsNotCaught(): void {
		$this->expectException(\LogicException::class);

		$this->api($this->createStub(IUser::class))->forUser(function (): Response {
			throw new \LogicException();
		});
	}

	public function testAnImmichFailureIsItsStatusWithItsErrorCode(): void {
		$response = $this->api($this->createStub(IUser::class))->forUser(static function (): Response {
			throw new ImmichException(ImmichError::Unreachable);
		});

		$this->assertSame(Http::STATUS_BAD_GATEWAY, $response->getStatus());
		$this->assertSame(['error' => 'unreachable'], json_decode($response->render(), true));
	}

	public function testAnImmichScopeFailureNamesTheMissingScope(): void {
		$response = $this->api($this->createStub(IUser::class))->forUser(static function (): Response {
			throw new ImmichException(ImmichError::Scope, 'asset.read');
		});

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame(['error' => 'scope', 'scope' => 'asset.read'], json_decode($response->render(), true));
	}
}
