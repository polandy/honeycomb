<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\ExportController;
use OCA\Honeycomb\Tests\Service\Export\ExportFixture;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\Files\GenericFileException;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ExportControllerTest extends TestCase {
	use ExportFixture;

	private function controller(mixed $upload, ?IUser $user, string $length = '100'): ExportController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($user);
		$request = $this->createStub(IRequest::class);
		$request->method('getUploadedFile')->willReturnCallback(static fn (string $key): mixed => $key === 'file' ? $upload : null);
		$request->method('getHeader')->willReturnCallback(static fn (string $name): string => $name === 'Content-Length' ? $length : '');
		return new ExportController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $this->service());
	}

	/** @return array{error: int, tmp_name: string} */
	private function upload(string $bytes = self::JPEG): array {
		return ['error' => UPLOAD_ERR_OK, 'tmp_name' => $this->uploaded($bytes)];
	}

	// spec: EDIT-008.11
	public function testAnswers201WithTheNewFile(): void {
		$response = $this->controller($this->upload(), $this->user())->create('/Photos', 'IMG.jpg');

		$this->assertSame(Http::STATUS_CREATED, $response->getStatus());
		$id = $this->created[0];
		$this->assertSame(['fileId' => $id, 'etag' => "etag-$id-2", 'path' => '/Photos/IMG.jpg', 'name' => 'IMG.jpg'], json_decode($response->render(), true));
	}

	/** @return array<string, array{\Closure(self): (array<string, mixed>|null), string, string, int, string}> */
	public static function failures(): array {
		$jpeg = static fn (self $test): array => $test->upload();
		return [
			'a missing folder' => [$jpeg, '/Gone', 'IMG.jpg', 404, 'folder-not-found'],
			'a path that leaves the user\'s files' => [$jpeg, '/Photos/../..', 'IMG.jpg', 400, 'request'],
			'a read-only folder' => [static function (self $test): array {
				$test->creatable = false;
				return $test->upload();
			}, '/Photos', 'IMG.jpg', 403, 'folder-not-writable'],
			'a bad name' => [$jpeg, '/Photos', 'a/b.jpg', 400, 'name'],
			'no name' => [$jpeg, '/Photos', '', 400, 'name'],
			'no JPEG' => [static fn (self $test): array => $test->upload('GIF89a'), '/Photos', 'IMG.jpg', 400, 'not-a-jpeg'],
			'too large' => [static fn (): array => ['error' => UPLOAD_ERR_INI_SIZE, 'tmp_name' => ''], '/Photos', 'IMG.jpg', 413, 'too-large'],
			'cut off' => [static fn (): array => ['error' => UPLOAD_ERR_PARTIAL, 'tmp_name' => ''], '/Photos', 'IMG.jpg', 400, 'request'],
			'no body' => [static fn (): null => null, '', '', 400, 'request'],
			'a full quota' => [static function (self $test): array {
				$test->free = 1;
				return $test->upload();
			}, '/Photos', 'IMG.jpg', 507, 'quota'],
			'a storage error' => [static function (self $test): array {
				$test->onWrite = static fn (): never => throw new GenericFileException('disk');
				return $test->upload();
			}, '/Photos', 'IMG.jpg', 500, 'storage'],
		];
	}

	// spec: EDIT-008.18
	public function testTheNameOfARawHasItsOwnCode(): void {
		$this->put('IMG.NEF');

		$response = $this->controller($this->upload(), $this->user())->create('/Photos', 'IMG.jpg');

		$this->assertSame([409, '{"error":"pairs-with-raw"}'], [$response->getStatus(), $response->render()]);
		$this->assertSame(['IMG.NEF' => 'theirs'], $this->contents());
	}

	/** @param \Closure(self): (array<string, mixed>|null) $prepare */
	// spec: EDIT-008.12, EDIT-008.14
	#[DataProvider('failures')]
	public function testEachFailureHasItsCodeAndLeavesNoFile(\Closure $prepare, string $folder, string $name, int $status, string $code): void {
		$response = $this->controller($prepare($this), $this->user())->create($folder, $name);

		$this->assertSame($status, $response->getStatus());
		$body = json_decode($response->render(), true);
		$this->assertIsArray($body);
		$this->assertSame($code, $body['error']);
		$this->assertSame([], $this->stored);
	}

	// spec: EDIT-008.14
	public function testAnEmptyBodyAbovePostMaxSizeIsTooLarge(): void {
		$ini = ini_get('post_max_size');
		if ($ini === false || $ini === '') {
			$this->fail('PHP has no post_max_size.');
		}
		$limit = ini_parse_quantity($ini);
		$this->assertGreaterThan(0, $limit);

		$response = $this->controller(null, $this->user(), (string)($limit + 1))->create();

		$this->assertSame([413, '{"error":"too-large"}'], [$response->getStatus(), $response->render()]);
	}

	// spec: APP-004.2
	public function testWithoutAUserNothingIsStored(): void {
		$response = $this->controller($this->upload(), null)->create('/Photos', 'IMG.jpg');

		$this->assertSame(Http::STATUS_UNAUTHORIZED, $response->getStatus());
		$this->assertSame([], $this->stored);
	}

	public function testIsAPostRouteForEveryUserWithTheCsrfCheck(): void {
		$method = new \ReflectionMethod(ExportController::class, 'create');

		$this->assertSame([['verb' => 'POST', 'url' => '/api/v1/exports']], array_map(static fn (\ReflectionAttribute $route): array => $route->getArguments(), $method->getAttributes(FrontpageRoute::class)));
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}
}
