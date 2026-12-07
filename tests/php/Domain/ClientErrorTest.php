<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\ClientError;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Tests\Service\ReasonOf;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ClientErrorTest extends TestCase {
	/** @return array{name: mixed, message: mixed, stack: mixed, version: mixed, count: mixed} */
	private static function valid(): array {
		return ['name' => 'TypeError', 'message' => 'x is undefined', 'stack' => "TypeError: x is undefined\n    at f", 'version' => '0.6.0', 'count' => 1];
	}

	// spec: APP-004.13
	public function testKeepsAValidReport(): void {
		$error = ClientError::fromRequest(...self::valid());

		$this->assertSame(['TypeError', 'x is undefined', "TypeError: x is undefined\n    at f", '0.6.0', 1], [$error->name, $error->message, $error->stack, $error->version, $error->count]);
	}

	// spec: APP-004.13
	public function testTakesTextsAtTheirLimitsCountedInCharacters(): void {
		$error = ClientError::fromRequest(name: str_repeat('é', 100), message: str_repeat('é', 500), stack: str_repeat('é', 4000), version: str_repeat('é', 20), count: PHP_INT_MAX);

		$this->assertSame([100, 500, 4000, 20], [mb_strlen($error->name), mb_strlen($error->message), mb_strlen($error->stack), mb_strlen($error->version)]);
		$this->assertSame('', ClientError::fromRequest(...array_replace(self::valid(), ['stack' => '']))->stack);
	}

	/** @return array<string, array{string, mixed, Reason}> */
	public static function malformed(): array {
		return [
			'missing name' => ['name', null, Reason::BadValue],
			'number for name' => ['name', 7, Reason::BadValue],
			'list for message' => ['message', ['a'], Reason::BadValue],
			'missing stack' => ['stack', null, Reason::BadValue],
			'number for version' => ['version', 6.0, Reason::BadValue],
			'text for count' => ['count', '3', Reason::BadValue],
			'fraction for count' => ['count', 1.5, Reason::BadValue],
			'bool for count' => ['count', true, Reason::BadValue],
			'zero count' => ['count', 0, Reason::BadValue],
			'negative count' => ['count', -2, Reason::BadValue],
			'name over 100' => ['name', str_repeat('n', 101), Reason::TooLarge],
			'message over 500' => ['message', str_repeat('é', 501), Reason::TooLarge],
			'stack over 4,000' => ['stack', str_repeat('s', 4001), Reason::TooLarge],
			'version over 20' => ['version', str_repeat('1', 21), Reason::TooLarge],
		];
	}

	// spec: APP-004.16
	#[DataProvider('malformed')]
	public function testRefusesAMalformedField(string $field, mixed $value, Reason $reason): void {
		$this->assertSame($reason, ReasonOf::call(static fn () => ClientError::fromRequest(...[...self::valid(), $field => $value])));
	}
}
