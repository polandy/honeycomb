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
use OCP\AppFramework\OCS\OCSNotFoundException;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ApiResponseTest extends TestCase {
	private FakeLogger $logger;

	#[\Override]
	protected function setUp(): void {
		$this->logger = new FakeLogger();
	}

	private function api(?IUser $user): ApiResponse {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($user);
		return ApiResponseFixture::make($session, $this->request(), $this->logger);
	}

	private function request(string $route = 'honeycomb.entry.index'): IRequest {
		$request = $this->createStub(IRequest::class);
		$request->method('getParam')->willReturnMap([['_route', null, $route]]);
		return $request;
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

	/** @return array<string, array{\Throwable}> */
	public static function unknownFailures(): array {
		return [
			'an exception' => [new \LogicException('secret /alice/files/a.jpg')],
			'an error' => [new \TypeError('secret /alice/files/a.jpg')],
		];
	}

	// spec: APP-004.11
	#[DataProvider('unknownFailures')]
	public function testAnUnknownFailureAnswersInternalWithOnlyItsReference(\Throwable $failure): void {
		$response = $this->api($this->createStub(IUser::class))->forUser(function () use ($failure): Response {
			throw $failure;
		});

		$this->assertInstanceOf(JSONResponse::class, $response);
		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
		$this->assertSame(['error' => 'internal', 'ref' => ApiResponseFixture::REFERENCE], $response->getData());
		$this->assertStringNotContainsString('secret', $response->render());
	}

	// spec: APP-004.11
	public function testAnUnknownFailureIsLoggedWithItsExceptionRouteAndReference(): void {
		$failure = new \LogicException('boom');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with(
			$this->callback('is_string'),
			['exception' => $failure, 'route' => 'honeycomb.entry.index', 'ref' => ApiResponseFixture::REFERENCE],
		);
		$api = ApiResponseFixture::make($this->session(), $this->request(), $logger);

		$api->forUser(function () use ($failure): Response {
			throw $failure;
		});
	}

	// spec: APP-004.11
	public function testAFailingLoggerStillAnswersInternal(): void {
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('error')->willThrowException(new \RuntimeException('log full'));
		$api = ApiResponseFixture::make($this->session(), $this->request(), $logger);

		$response = $api->forUser(function (): Response {
			throw new \LogicException('boom');
		});

		$this->assertSame(['error' => 'internal', 'ref' => ApiResponseFixture::REFERENCE], json_decode($response->render(), true));
	}

	/** @return array<string, array{class-string<\Throwable>}> */
	public static function passThroughFailures(): array {
		$security = 'OC\\AppFramework\\Middleware\\Security\\Exceptions\\SecurityException';
		if (!class_exists($security)) {
			class_alias(FakeSecurityException::class, $security);
		}
		return [
			'a security exception' => [FakeSecurityException::class],
			'an OCS exception' => [OCSNotFoundException::class],
		];
	}

	// spec: APP-004.11
	/** @param class-string<\Throwable> $class */
	#[DataProvider('passThroughFailures')]
	public function testAControlFlowExceptionOfNextcloudPassesThrough(string $class): void {
		try {
			$this->api($this->createStub(IUser::class))->forUser(function () use ($class): Response {
				throw new $class();
			});
			$this->fail('The exception was swallowed.');
		} catch (\Throwable $passed) {
			$this->assertInstanceOf($class, $passed);
		}

		$this->assertSame([], $this->logger->lines);
	}

	private function session(): IUserSession {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->createStub(IUser::class));
		return $session;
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
