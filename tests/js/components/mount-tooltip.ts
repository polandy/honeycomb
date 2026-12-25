// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mount } from '@vue/test-utils'
import AppTooltip from '../../../src/components/AppTooltip.vue'

/** Mounts the app's tooltip, which keeps the blocked controls of an attached component from running (APP-002.14). */
export const mountTooltip = () => mount(AppTooltip, { attachTo: document.body })
