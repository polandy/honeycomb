<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

/** Why a picture was not copied; the client words each one (IMMICH-008.19). */
enum CopyFailure: string {
	/** Immich no longer holds an asset, or holds it in its trash. */
	case Gone = 'gone';
	/** Immich did not answer, or broke off while sending. */
	case NoAnswer = 'noAnswer';
	/** The bytes received differ from Immich's checksum. */
	case Checksum = 'checksum';
	/** The bytes received differ from Immich's size. */
	case Size = 'size';
	case NoSpace = 'noSpace';
	case NoPermission = 'noPermission';
	/** No free name was left within the suffixes. */
	case Name = 'name';
}
