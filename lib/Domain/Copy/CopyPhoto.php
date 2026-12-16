<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** One photo of a copy request: its files and the XMP packet to write into its copy, if any. */
final readonly class CopyPhoto {
	/** @param non-empty-list<CopySource> $files */
	public function __construct(
		public array $files,
		public ?string $xmp,
	) {
	}

	/**
	 * The files the mode copies, members first, then sidecars, each in the order sent.
	 * @return list<CopySource>
	 */
	public function filesOf(CopyMode $mode): array {
		$taken = array_filter($this->files, static fn (CopySource $file): bool => $mode->takes($file->kind));
		$sidecars = array_filter($taken, static fn (CopySource $file): bool => $file->kind === CopyFileKind::Sidecar);
		return [...array_diff_key($taken, $sidecars), ...$sidecars];
	}
}
