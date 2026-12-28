<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\DownloadController;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Service\Download\DownloadPlanner;
use OCA\Honeycomb\Service\Download\DownloadTickets;
use OCA\Honeycomb\Service\Download\ZipStream;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Tests\Service\Download\MemorySession;
use OCA\Honeycomb\Tests\Service\Download\ZipEntries;
use OCA\Honeycomb\Tests\Service\FakeFileIdSearch;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use OCA\Honeycomb\Tests\Service\SharedStorages;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UseSession;
use OCP\AppFramework\Http\IOutput;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Http\StreamTraversableResponse;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use ReflectionMethod;

final class DownloadControllerTest extends TestCase {
	use FakeFileIdSearch;
	use SharedStorages;

	private const int NOW = 1_796_810_400;
	private const array CONTENTS = [
		1 => 'jpeg-one-1',
		2 => 'raw-one-22',
		3 => 'jpeg-two-3',
		4 => 'secret-444',
		5 => 'notes-5555',
		6 => 'IMG_1.NEF sidecar',
	];
	private const array NAMES = [1 => 'IMG_1.JPG', 2 => 'IMG_1.NEF', 3 => 'img_1.jpg', 4 => 'private.jpg', 5 => 'notes.txt', 6 => 'IMG_1.NEF.xmp'];
	private const array MIMES = [1 => 'image/jpeg', 2 => 'image/x-dcraw', 3 => 'image/jpeg', 4 => 'image/jpeg', 5 => 'text/plain', 6 => 'application/octet-stream'];

	/** @var list<string> */
	private array $opened = [];
	private int $now = self::NOW;
	private int $drawn = 0;
	private ?MemorySession $session = null;
	/** @var array<int, true> */
	private array $vanished = [];
	private bool $unopenable = false;

	private function controller(bool $loggedIn = true): DownloadController {
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('search')->willReturnCallback(self::fileIdSearch(fn (int $id): ?Node => isset(self::CONTENTS[$id]) && !isset($this->vanished[$id]) ? $this->file($id) : null));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $user : null);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => 'ticket' . ++$this->drawn);
		$this->session ??= new MemorySession();
		$planner = new DownloadPlanner(new UserPhotos(new UserFolderResolver($root)));
		$tickets = new DownloadTickets($this->session, $random, $time);
		return new DownloadController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $planner, new ZipStream($this->createStub(LoggerInterface::class)), $time, $tickets);
	}

	/** The ticket the check hands out for `$pictures`. */
	private function ticket(mixed $pictures): string {
		$answer = json_decode($this->controller()->check($pictures)->render(), true);
		$this->assertIsArray($answer);
		$this->assertIsString($answer['ticket']);
		return $answer['ticket'];
	}

	/**
	 * What the browser gets when it opens the check's ticket for `$pictures`.
	 *
	 * @return Response<*, *>
	 */
	private function download(mixed $pictures): Response {
		return $this->controller()->download($this->ticket($pictures));
	}

	private function state(string $ticket): string {
		$answer = json_decode($this->controller()->state($ticket)->render(), true);
		$this->assertIsArray($answer);
		$this->assertIsString($answer['state']);
		return $answer['state'];
	}

	private function file(int $id): File {
		$file = $this->createMock(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn(self::NAMES[$id]);
		$file->method('getMimetype')->willReturn(self::MIMES[$id]);
		$file->method('getSize')->willReturn(strlen(self::CONTENTS[$id]));
		$file->method('getMTime')->willReturn(self::NOW);
		$file->method('isReadable')->willReturn($id !== 4);
		$file->method('getStorage')->willReturn($this->ownStorage());
		$file->method('fopen')->willReturnCallback(function (string $mode) use ($id) {
			$this->opened[] = "$id:$mode";
			return $this->unopenable ? false : MemoryStream::of(self::CONTENTS[$id]);
		});
		foreach (['putContent', 'delete', 'move', 'copy', 'touch', 'lock', 'changeLock'] as $mutation) {
			$file->expects($this->never())->method($mutation);
		}
		return $file;
	}

	// spec: DOWNLOAD-001.1
	public function testOneReadableFileIsAnsweredAsItself(): void {
		$response = $this->download([[1, 4]]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(self::CONTENTS[1], $this->body($response));
		$headers = $this->headers($response);
		$this->assertSame('attachment; filename="IMG_1.JPG"; filename*=UTF-8\'\'IMG_1.JPG', $headers['Content-Disposition']);
		$this->assertSame('image/jpeg', $headers['Content-Type']);
		$this->assertSame('10', $headers['Content-Length']);
	}

	public function testANameOutsideAsciiKeepsAFallbackAndItsUtf8Form(): void {
		$this->assertSame(
			'attachment; filename="_ber 50%.jpg"; filename*=UTF-8\'\'%C3%9Cber%2050%25.jpg',
			DownloadController::disposition('Über 50%.jpg'),
		);
		$this->assertSame('attachment; filename="a_b.jpg"; filename*=UTF-8\'\'a%22b.jpg', DownloadController::disposition('a"b.jpg'));
	}

	// spec: DOWNLOAD-001.2
	// spec: DOWNLOAD-001.3
	// spec: DOWNLOAD-001.4
	public function testSeveralFilesAreOneZipOfExactlyTheReadableSelection(): void {
		$response = $this->download([[1, 2], [3], [4], [5], [99]]);

		$this->assertSame('attachment; filename="honeycomb-2-photos-2026-12-09.zip"; filename*=UTF-8\'\'honeycomb-2-photos-2026-12-09.zip', $this->headers($response)['Content-Disposition']);
		$this->assertSame('application/zip', $this->headers($response)['Content-Type']);
		$this->assertSame(['IMG_1.JPG' => self::CONTENTS[1], 'IMG_1.NEF' => self::CONTENTS[2], 'img_1 (2).jpg' => self::CONTENTS[3]], $this->entries($this->body($response)));
	}

	// spec: DOWNLOAD-001.16
	public function testASidecarIsNeverSentButCountedAsLeftOut(): void {
		$entries = $this->entries($this->body($this->download([[1, 2, 6]])));

		$this->assertSame(['IMG_1.JPG', 'IMG_1.NEF'], array_keys($entries));
		$this->assertSame(['pictures' => 1, 'files' => 2, 'skipped' => 1, 'bytes' => 20, 'ticket' => 'ticket2'], json_decode($this->controller()->check([[1, 2, 6]])->render(), true));
		$this->assertSame(self::CONTENTS[1], $this->body($this->download([[1, 6]])));
	}

	// spec: DOWNLOAD-001.8
	public function testTheOriginalsAreOnlyReadAndStayAsTheyWere(): void {
		$before = array_map(self::checksum(...), self::CONTENTS);

		$entries = $this->entries($this->body($this->download([[1, 2], [3]])));
		$single = $this->body($this->download([[3]]));

		$this->assertSame([$before[1], $before[2], $before[3]], array_values(array_map(self::checksum(...), $entries)));
		$this->assertSame($before[3], self::checksum($single));
		$this->assertSame(['1:rb', '2:rb', '3:rb', '3:rb'], $this->opened);
	}

	// spec: DOWNLOAD-001.5
	// spec: DOWNLOAD-001.4
	public function testTheCheckCountsWhatIsReadableAndWhatIsLeftOut(): void {
		$response = $this->controller()->check([[1, 2], [3, 4]]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['pictures' => 2, 'files' => 3, 'skipped' => 1, 'bytes' => 30, 'ticket' => 'ticket1'], json_decode($response->render(), true));
		$this->assertSame([], $this->opened);
	}

	// spec: DOWNLOAD-001.6
	public function testNothingReadableIsNotFoundAndGetsNoTicket(): void {
		$response = $this->controller()->check([[4], [5], [99]]);

		$this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
		$this->assertSame(['error' => 'image-not-found'], json_decode($response->render(), true));
		$this->assertSame(0, $this->drawn);
		$this->assertSame([], $this->opened);
	}

	// spec: DOWNLOAD-001.18
	public function testATicketStartsTheDownloadOnceAndSaysSo(): void {
		$ticket = $this->ticket([[1, 2]]);
		$this->assertSame('waiting', $this->state($ticket));

		$this->assertSame(Http::STATUS_OK, $this->controller()->download($ticket)->getStatus());
		$this->assertSame('started', $this->state($ticket));
		$again = $this->controller()->download($ticket);
		$this->assertSame(Http::STATUS_NO_CONTENT, $again->getStatus());
		$this->assertSame('started', $this->state($ticket));
	}

	// spec: DOWNLOAD-001.18
	public function testAnExpiredOrUnknownTicketLeavesThePageAndSendsNothing(): void {
		$ticket = $this->ticket([[1]]);
		$this->now = self::NOW + DownloadTickets::LIFETIME_SECONDS;

		$response = $this->controller()->download($ticket);
		$unknown = $this->controller()->download('nosuchticket');

		$this->assertSame(Http::STATUS_NO_CONTENT, $response->getStatus());
		$this->assertSame(Http::STATUS_NO_CONTENT, $unknown->getStatus());
		$this->assertNotInstanceOf(StreamTraversableResponse::class, $response);
		$this->assertSame('expired', $this->state($ticket));
		$this->assertSame('expired', $this->state('nosuchticket'));
		$this->assertSame([], $this->opened);
	}

	// spec: DOWNLOAD-001.18
	public function testFilesGoneSinceTheCheckLeaveThePageAndSayUnreadable(): void {
		$ticket = $this->ticket([[1]]);
		$this->vanished[1] = true;

		$this->assertSame(Http::STATUS_NO_CONTENT, $this->controller()->download($ticket)->getStatus());
		$this->assertSame('unreadable', $this->state($ticket));
	}

	// spec: DOWNLOAD-001.18
	public function testAFileThatCannotBeOpenedLeavesThePageAndSaysFailed(): void {
		$ticket = $this->ticket([[1]]);
		$this->unopenable = true;

		$this->assertSame(Http::STATUS_NO_CONTENT, $this->controller()->download($ticket)->getStatus());
		$this->assertSame('failed', $this->state($ticket));
	}

	/** @return array<string, array{mixed, string}> */
	public static function malformed(): array {
		return [
			'no list' => [['a' => [1]], 'not-a-list'],
			'an empty picture' => [[[]], 'not-a-list'],
			'a picture that is no list' => [[7], 'not-a-list'],
			'a non-positive id' => [[[0]], 'bad-file-id'],
			'an id that is no integer' => [[['7']], 'bad-file-id'],
			'an id twice' => [[[1], [1]], 'duplicate'],
			'too many ids' => [[range(1, Limits::ENTRIES + 1)], 'too-many'],
		];
	}

	// spec: DOWNLOAD-001.7
	#[DataProvider('malformed')]
	public function testAMalformedRequestIsRefused(mixed $pictures, string $reason): void {
		$response = $this->controller()->check($pictures);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame(['error' => 'request', 'reason' => $reason], json_decode($response->render(), true));
		$this->assertSame(0, $this->drawn);
		$this->assertSame([], $this->opened);
	}

	// spec: DOWNLOAD-001.11
	public function testWithoutAUserNothingIsRead(): void {
		$ticket = $this->ticket([[1]]);

		$this->assertSame(Http::STATUS_NO_CONTENT, $this->controller(loggedIn: false)->download($ticket)->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->state($ticket)->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->check([[1]])->getStatus());
		$this->assertSame([], $this->opened);
	}

	// spec: DOWNLOAD-001.11
	public function testTheCheckIsAPostRouteWithTheCsrfCheckThatKeepsTheTicket(): void {
		$method = new ReflectionMethod(DownloadController::class, 'check');

		$this->assertSame(['verb' => 'POST', 'url' => '/api/v1/download/check'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
		$this->assertCount(1, $method->getAttributes(UseSession::class));
	}

	// spec: DOWNLOAD-001.11
	// spec: DOWNLOAD-001.18
	public function testTheDownloadIsAGetOfTheTicketThatTheTicketGuards(): void {
		$method = new ReflectionMethod(DownloadController::class, 'download');

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/download/{ticket}', 'requirements' => ['ticket' => '[A-Za-z0-9]+']], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(NoCSRFRequired::class));
		$this->assertCount(1, $method->getAttributes(UseSession::class));
	}

	// spec: DOWNLOAD-001.11
	public function testTheTicketStateIsAGetWithTheCsrfCheck(): void {
		$method = new ReflectionMethod(DownloadController::class, 'state');

		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/download/{ticket}/state', 'requirements' => ['ticket' => '[A-Za-z0-9]+']], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}

	/**
	 * @return array<string, string> the headers set, without the server's defaults
	 * @param Response<*, *> $response
	 */
	private function headers(Response $response): array {
		/** @var array<string, string> */
		return (new \ReflectionProperty(Response::class, 'headers'))->getValue($response);
	}

	/** @param Response<*, *> $response */
	private function body(Response $response): string {
		$this->assertInstanceOf(StreamTraversableResponse::class, $response);
		$body = '';
		$output = $this->createStub(IOutput::class);
		$output->method('setOutput')->willReturnCallback(function (string $chunk) use (&$body): void {
			$body .= $chunk;
		});
		$response->callback($output);
		return $body;
	}

	private static function checksum(string $bytes): string {
		return hash('sha256', $bytes);
	}

	/** @return array<string, string> */
	private function entries(string $zipBytes): array {
		return ZipEntries::bytes($zipBytes);
	}
}
