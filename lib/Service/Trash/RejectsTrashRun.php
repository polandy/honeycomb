<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\WorkerLease;

/**
 * The state of one user's delete-rejected run: the pictures fixed at the start, each file's answer, the pictures still queued, Stop and the end (DELETE-005.44, ADR 0108).
 * @psalm-type RunFile = array{fileId: int, etag: string}
 * @psalm-type RunPicture = array{id: int, folder: string, files: list<RunFile>, bytes: int, keep?: list<int>, subfolders?: array{string, string}, flag?: string, rows?: array<int, string>}
 * @psalm-type TrashCall = array{expect: ?string, subfolders: ?array{string, string}, pictures: array<int, list<array{fileId: int, etag: string, permanent?: true}>>, keeps: list<list<int>>, chosen: list<?array{flag: string, rows: array<int, string>}>}
 * @psalm-type Answer = array{id: int, files: list<array{fileId: int, result: string}>}
 * @psalm-type View = array{id: string, state: string, total: int, answered: int, reason: ?string, answers: list<Answer>, pictures?: list<RunPicture>, queued?: list<int>}
 */
final class RejectsTrashRun {
	/** The end of a run whose every picture has an answer. */
	public const string DONE = 'done';
	/** The end of a run the user stopped. */
	public const string STOPPED = 'stopped';
	/** The end of a run the server could not go on with, its reason in `reason`. */
	public const string FAILED = 'failed';
	/** A chunk whose trash call threw this often in a row answers `failed`, so a broken file cannot hold the run (DELETE-005.48). */
	public const int MOST_TRIES = 3;
	private const int VERSION = 1;
	/** Results after which a file is gone from its folder and is never sent again. */
	private const array GONE = [TrashResult::Trashed->value, TrashResult::Deleted->value, TrashResult::NotFound->value];
	/** Results that keep the whole picture in place: it changed or was rescued (DELETE-005.13). */
	private const array STAYED = [TrashResult::DecisionChanged->value, TrashResult::Changed->value];
	/** Results of a file the trash bin would not keep (ADR 0036). */
	private const array UNKEPT = [TrashResult::NoTrashBin->value, TrashResult::TooLarge->value];

	/**
	 * @param list<RunPicture> $pictures
	 * @param array<int, array<int, string>> $results per picture id, the answer per file id, a `TrashResult` value
	 * @param list<int> $queued the ids of the pictures still to send, in order
	 * @param list<int> $permanent the file ids the user confirmed to delete for good
	 * @param list<int> $log the picture ids in the order their answers landed; the page reads it from a cursor
	 * @param ?WorkerLease $lease the worker that runs the run
	 * @param int $tries how often the trash call of the next chunk threw in a row
	 */
	public function __construct(
		public readonly string $id,
		public readonly array $pictures,
		public readonly array $results = [],
		public readonly array $queued = [],
		public readonly array $permanent = [],
		public readonly array $log = [],
		public readonly bool $stop = false,
		public readonly ?string $end = null,
		public readonly ?string $reason = null,
		public readonly ?WorkerLease $lease = null,
		public readonly int $tries = 0,
	) {
	}

	/**
	 * A new run of the pictures, all queued.
	 * @param list<RunPicture> $pictures
	 */
	public static function of(string $id, array $pictures): self {
		return new self($id, $pictures, queued: array_column($pictures, 'id'));
	}

	/** Whether the run will move nothing more. */
	public function ended(): bool {
		return $this->end !== null;
	}

	/** Whether a worker other than `$token` holds the run at `$now`. */
	public function heldByOther(string $token, int $now): bool {
		return $this->lease !== null && !$this->lease->heldBy($token) && $this->lease->openAt($now);
	}

	/** Whether `$token` holds the run. */
	public function heldBy(string $token): bool {
		return $this->lease?->heldBy($token) === true;
	}

	/**
	 * The next queued pictures, at most `$pictures` of them and `$files` files, each as the trash request of its files not gone yet.
	 * @return array<int, list<array{fileId: int, etag: string, permanent?: true}>> by picture id, in queue order
	 */
	public function pending(int $pictures, int $files): array {
		$byId = array_column($this->pictures, null, 'id');
		$chunk = [];
		$count = 0;
		foreach ($this->queued as $id) {
			$request = $this->request($byId[$id]);
			if ($chunk !== [] && (count($chunk) >= $pictures || $count + count($request) > $files)) {
				break;
			}
			$chunk[$id] = $request;
			$count += count($request);
		}
		return $chunk;
	}

	/**
	 * The chunk as one trash call per check: rejected pictures, chosen ones with the flags they had, then RAWs with the JPEG that stays, a call per subfolder pair (DELETE-006.12, ADR 0138).
	 * @param array<int, list<array{fileId: int, etag: string, permanent?: true}>> $chunk
	 * @return list<TrashCall>
	 */
	public function calls(array $chunk): array {
		$byId = array_column($this->pictures, null, 'id');
		$calls = [];
		foreach ($chunk as $id => $files) {
			$picture = $byId[$id];
			$expect = isset($picture['keep']) ? TrashExpectation::RawRemovable : (isset($picture['flag']) ? null : TrashExpectation::Rejected);
			$subfolders = $picture['subfolders'] ?? null;
			$key = ($expect === null ? '1' : ($expect === TrashExpectation::Rejected ? '0' : '2')) . implode('/', $subfolders ?? []);
			$calls[$key] ??= ['expect' => $expect?->value, 'subfolders' => $subfolders, 'pictures' => [], 'keeps' => [], 'chosen' => []];
			$calls[$key]['pictures'][$id] = $files;
			$calls[$key]['keeps'][] = $picture['keep'] ?? [];
			$calls[$key]['chosen'][] = isset($picture['flag']) ? ['flag' => $picture['flag'], 'rows' => $picture['rows'] ?? []] : null;
		}
		ksort($calls, SORT_STRING);
		return array_values($calls);
	}

	/**
	 * The run with the answers of a chunk; it ends `done` once nothing is queued, or `stopped` after a Stop.
	 * @param array<int, list<array{fileId: int, result: TrashResult}>> $answers by picture id
	 */
	public function answered(array $answers): self {
		$results = $this->results;
		$answered = [];
		// A later confirm may have replaced a picture while its chunk was in flight; a file that went counts for the picture that holds it now (DELETE-005.27).
		$gone = self::goneFiles($answers);
		foreach ($this->pictures as ['id' => $id, 'files' => $pictureFiles]) {
			$files = array_column($pictureFiles, 'fileId', 'fileId');
			$own = array_intersect_key(self::resultsOf($answers[$id] ?? []) + $gone, $files);
			if ($own === [] && !isset($answers[$id])) {
				continue;
			}
			$results[$id] = $own + ($results[$id] ?? []);
			$unsent = array_diff_key($files, $own, array_intersect($results[$id], self::GONE));
			if ($unsent === [] || !in_array($id, $this->queued, true)) {
				$answered[] = $id;
			}
		}
		$queued = array_values(array_diff($this->queued, $answered));
		$run = $this->with(['results' => array_filter($results), 'queued' => $queued, 'log' => [...$this->log, ...$answered], 'tries' => 0]);
		if ($run->ended()) {
			return $run;
		}
		return $run->stop ? $run->ending(self::STOPPED) : ($queued === [] ? $run->ending(self::DONE) : $run);
	}

	/**
	 * The files the answers say are gone.
	 * @param array<int, list<array{fileId: int, result: TrashResult}>> $answers by picture id
	 * @return array<int, string> the result by file id
	 */
	private static function goneFiles(array $answers): array {
		return array_intersect(self::resultsOf(array_merge([], ...array_values($answers))), self::GONE);
	}

	/**
	 * @param list<array{fileId: int, result: TrashResult}> $files
	 * @return array<int, string> the result by file id
	 */
	private static function resultsOf(array $files): array {
		return array_map(static fn (TrashResult $result): string => $result->value, array_column($files, 'result', 'fileId'));
	}

	/**
	 * The answers that stand: a picture confirmed again since `$sent` that moved nothing was checked by its old decision, so it stays queued for the new one (ADR 0138).
	 * @param array<int, list<array{fileId: int, result: TrashResult}>> $answers by picture id
	 * @return array<int, list<array{fileId: int, result: TrashResult}>>
	 */
	public function standing(array $answers, self $sent): array {
		$now = array_column($this->pictures, null, 'id');
		$before = array_column($sent->pictures, null, 'id');
		return array_filter(
			$answers,
			static fn (array $files, int $id): bool => ($now[$id] ?? null) === ($before[$id] ?? null) || array_filter($files, static fn (array $file): bool => in_array($file['result']->value, self::GONE, true)) !== [],
			ARRAY_FILTER_USE_BOTH,
		);
	}

	/**
	 * The run after the trash call of the chunk threw: tried again later, and after `MOST_TRIES` in a row answered `failed` (DELETE-005.48).
	 * @param array<int, list<array{fileId: int, etag: string, permanent?: true}>> $chunk
	 */
	public function threw(array $chunk): self {
		if ($this->tries + 1 < self::MOST_TRIES) {
			return $this->with(['tries' => $this->tries + 1]);
		}
		return $this->answered(array_map(static fn (array $files): array => array_map(static fn (array $file): array => ['fileId' => $file['fileId'], 'result' => TrashResult::Failed], $files), $chunk));
	}

	/**
	 * The run with a further delete's pictures: one holding a file that is queued or gone is not added twice, one that stayed or failed is replaced and queued again (DELETE-005.27); a queued one confirmed with another flag takes that decision (ADR 0138). A run asked to stop goes on with these pictures alone.
	 * @param list<RunPicture> $pictures
	 */
	public function joined(array $pictures): self {
		return $this->resumed()->adding($pictures);
	}

	/** The run going on after a Stop without the pictures it held back, so a later confirm sends only what it names (DELETE-005.12). */
	private function resumed(): self {
		return ($this->stop ? $this->withdrawn() : $this)->with(['stop' => false, 'end' => null, 'reason' => null]);
	}

	/** The run with its queued pictures answered `skipped`, as Stop left them, and their confirms to delete for good taken back; one whose chunk is in flight answers again when it is done (DELETE-005.12). */
	private function withdrawn(): self {
		$byId = array_column($this->pictures, null, 'id');
		$results = $this->results;
		foreach ($this->queued as $id) {
			$results[$id] = ($results[$id] ?? []) + array_fill_keys(array_column($byId[$id]['files'], 'fileId'), TrashResult::Skipped->value);
		}
		$held = array_merge([], ...array_map(static fn (int $id): array => array_column($byId[$id]['files'], 'fileId'), $this->queued));
		return $this->with(['results' => $results, 'queued' => [], 'permanent' => array_values(array_diff($this->permanent, $held)), 'log' => [...$this->log, ...$this->queued]]);
	}

	/**
	 * The run with further pictures queued, those it holds already left out or replaced.
	 * @param list<RunPicture> $pictures
	 */
	private function adding(array $pictures): self {
		$held = [];
		foreach ($this->pictures as $picture) {
			$queued = in_array($picture['id'], $this->queued, true);
			foreach ($picture['files'] as $file) {
				if ($queued || in_array($this->results[$picture['id']][$file['fileId']] ?? null, self::GONE, true)) {
					$held[$file['fileId']] = true;
				}
			}
		}
		$fresh = [];
		$again = [];
		foreach ($pictures as $picture) {
			$ids = array_column($picture['files'], 'fileId');
			if (array_intersect_key($held, array_flip($ids)) === []) {
				$fresh[] = $picture;
				$held += array_fill_keys($ids, true);
			} elseif (isset($picture['flag'])) {
				$again[implode(',', $ids)] = $picture;
			}
		}
		$replaced = array_flip(array_merge([], ...array_map(static fn (array $picture): array => array_column($picture['files'], 'fileId'), $fresh)));
		$kept = array_values(array_filter($this->pictures, static fn (array $picture): bool => array_intersect_key($replaced, array_flip(array_column($picture['files'], 'fileId'))) === []));
		$keptIds = array_column($kept, 'id');
		return $this->with([
			'pictures' => [...array_map(fn (array $picture): array => $this->confirmedAgain($picture, $again), $kept), ...$fresh],
			'results' => array_intersect_key($this->results, array_flip($keptIds)),
			'queued' => [...array_values(array_intersect($this->queued, $keptIds)), ...array_column($fresh, 'id')],
		]);
	}

	/**
	 * The picture, one still queued with the files, flag and rows of its later confirm in `$again`; the same flag says nothing new, so a repeated start lifts no hold.
	 * @param RunPicture $picture
	 * @param array<string, RunPicture> $again by the picture's file ids
	 * @return RunPicture
	 */
	private function confirmedAgain(array $picture, array $again): array {
		$later = $again[implode(',', array_column($picture['files'], 'fileId'))] ?? null;
		if ($later === null || isset($picture['keep']) || ($later['flag'] ?? null) === ($picture['flag'] ?? null) || !in_array($picture['id'], $this->queued, true)) {
			return $picture;
		}
		return array_replace($later, ['id' => $picture['id']]);
	}

	/**
	 * The run with a later part of its start joined like a second delete, a Stop kept, and a run that ended done opened again (DELETE-005.53).
	 * @param non-empty-list<RunPicture> $pictures
	 */
	public function extended(array $pictures): self {
		return $this->adding($pictures)->with($this->end === self::DONE ? ['end' => null, 'reason' => null] : []);
	}

	/** The run with its failed pictures queued again, their files not gone sent with the ETags of the start (DELETE-005.29). */
	public function retried(): self {
		$run = $this->resumed();
		$failed = [];
		foreach ($run->pictures as $picture) {
			$results = $run->results[$picture['id']] ?? [];
			if (array_diff($results, [TrashResult::Skipped->value]) !== [] && !in_array($picture['id'], $run->queued, true) && array_intersect($results, [...self::STAYED, ...self::UNKEPT]) === [] && array_diff($results, self::GONE) !== []) {
				$failed[] = $picture['id'];
			}
		}
		return $failed === [] ? $this : $run->queueing($failed);
	}

	/**
	 * The run with the confirmed files the trash bin would not keep queued again to be deleted for good (DELETE-005.14, ADR 0036).
	 * @param list<int> $fileIds
	 */
	public function permanently(array $fileIds): self {
		$run = $this->resumed();
		$confirmed = [];
		$pictures = [];
		foreach ($run->results as $id => $files) {
			foreach ($files as $fileId => $result) {
				if (in_array($fileId, $fileIds, true) && in_array($result, self::UNKEPT, true) && !in_array($id, $run->queued, true)) {
					$confirmed[] = $fileId;
					$pictures[$id] = $id;
				}
			}
		}
		if ($confirmed === []) {
			return $this;
		}
		return $run->queueing(array_values($pictures))->with(['permanent' => array_values(array_unique([...$run->permanent, ...$confirmed]))]);
	}

	/**
	 * The run with pictures it holds queued again.
	 * @param list<int> $ids
	 */
	private function queueing(array $ids): self {
		return $this->with(['queued' => [...$this->queued, ...$ids]]);
	}

	/** The run ended with `$end`, its lease let go. */
	public function ending(string $end, ?string $reason = null): self {
		$run = $end === self::STOPPED ? $this->closingPartlyGone() : $this;
		return $run->with(['end' => $end, 'reason' => $reason, 'lease' => null]);
	}

	/** The run with its queued pictures of which a file went answered, the rest of their files `skipped`, so a Stop hides no moved file. */
	private function closingPartlyGone(): self {
		$byId = array_column($this->pictures, null, 'id');
		$results = $this->results;
		$closed = [];
		foreach ($this->queued as $id) {
			if (array_intersect($results[$id] ?? [], self::GONE) !== []) {
				$results[$id] += array_fill_keys(array_column($byId[$id]['files'], 'fileId'), TrashResult::Skipped->value);
				$closed[] = $id;
			}
		}
		return $this->with(['results' => $results, 'queued' => array_values(array_diff($this->queued, $closed)), 'log' => [...$this->log, ...$closed]]);
	}

	/** The run with a Stop asked for; one no worker holds at `$now` ends `stopped` at once. */
	public function stopping(int $now): self {
		if ($this->ended()) {
			return $this;
		}
		$run = $this->with(['stop' => true]);
		return $run->lease?->openAt($now) === true ? $run : $run->ending(self::STOPPED);
	}

	/** The run held by `$lease`, or let go with null. */
	public function leased(?WorkerLease $lease): self {
		return $this->with(['lease' => $lease]);
	}

	/**
	 * What the page shows: the counts, the answers landed after the cursor `$after`, and with `$full` the pictures and those still queued.
	 * Each picture answers once, at its latest log entry; one a join replaced answers again only after it is answered again (DELETE-005.45).
	 * @return View
	 */
	public function view(int $after, bool $full): array {
		$latest = array_flip($this->log);
		$answers = [];
		foreach (array_slice($this->log, max(0, $after), preserve_keys: true) as $at => $id) {
			if ($latest[$id] === $at && isset($this->results[$id])) {
				$answers[] = ['id' => $id, 'files' => $this->answerOf($id)];
			}
		}
		$state = $this->end ?? ($this->stop ? 'stopping' : 'running');
		$view = ['id' => $this->id, 'state' => $state, 'total' => count($this->pictures), 'answered' => count($this->log), 'reason' => $this->reason, 'answers' => $answers];
		if (!$full) {
			return $view;
		}
		// The rows may be of files the user cannot reach, so they stay on the server.
		$shown = array_map(static function (array $picture): array {
			unset($picture['rows']);
			return $picture;
		}, $this->pictures);
		return $view + ['pictures' => $shown, 'queued' => $this->queued];
	}

	/** @return array<string, mixed> the stored form */
	public function toArray(): array {
		return array_merge(['version' => self::VERSION], $this->fields(), ['lease' => $this->lease?->toArray()]);
	}

	/**
	 * The run from its stored form.
	 * @param array<array-key, mixed> $stored
	 * @throws \UnexpectedValueException for anything that is no stored run
	 */
	public static function fromArray(array $stored): self {
		return RejectsTrashRunForm::parse($stored, self::VERSION, [null, self::DONE, self::STOPPED, self::FAILED]);
	}

	/**
	 * Every file of the picture with its answer; a file without one yet answers `skipped`.
	 * @return list<array{fileId: int, result: string}>
	 */
	private function answerOf(int $id): array {
		$picture = array_column($this->pictures, null, 'id')[$id];
		return array_map(fn (array $file): array => ['fileId' => $file['fileId'], 'result' => $this->results[$id][$file['fileId']] ?? TrashResult::Skipped->value], $picture['files']);
	}

	/**
	 * The trash request of the picture's files not gone yet, those the user confirmed marked permanent.
	 * @param RunPicture $picture
	 * @return list<array{fileId: int, etag: string, permanent?: true}>
	 */
	private function request(array $picture): array {
		$request = [];
		foreach ($picture['files'] as $file) {
			if (in_array($this->results[$picture['id']][$file['fileId']] ?? null, self::GONE, true)) {
				continue;
			}
			$request[] = in_array($file['fileId'], $this->permanent, true) ? $file + ['permanent' => true] : $file;
		}
		return $request;
	}

	/** @return array<string, mixed> */
	private function fields(): array {
		return ['id' => $this->id, 'pictures' => $this->pictures, 'results' => $this->results, 'queued' => $this->queued, 'permanent' => $this->permanent, 'log' => $this->log, 'stop' => $this->stop, 'end' => $this->end, 'reason' => $this->reason, 'lease' => $this->lease, 'tries' => $this->tries];
	}

	/** @param array<string, mixed> $changes */
	private function with(array $changes): self {
		/** @psalm-suppress MixedArgument The fields come from this run, typed by its constructor. */
		return new self(...array_merge($this->fields(), $changes));
	}
}
