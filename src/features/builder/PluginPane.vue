<script setup lang="ts">
/**
 * 4. Generated plugin: the deterministic specification (schemas, limits, permissions — always
 * none —, acceptance criteria, examples), the generated source, manifest, dependencies and tests
 * (read-only: never executed), static validation per check, the blocked executable tests and why,
 * the stage, blocked reasons and registry status. Registering a draft is admin-only.
 */
import { computed, ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import CodeViewer from './CodeViewer.vue'
import { checkMeta, fmtTime, stageColor, stageText, textOr } from './format'
import StateNote from './StateNote.vue'
import { useBuilder } from './store'

const b = useBuilder()
const auth = useAuth()
const p = computed(() => b.plug)
const files = computed(() => Object.keys(p.value?.files ?? {}).sort((a, z) => (a === 'plugin.py' ? -1 : z === 'plugin.py' ? 1 : a.localeCompare(z))))
const tests = computed(() => files.value.filter((f) => /(^|\/)tests?\//.test(f) || /(^|\/)test_[^/]*\.py$/.test(f)))
const file = ref<string | null>(null)
watch(files, (f) => (file.value = f.includes(file.value ?? '') ? file.value : (f[0] ?? null)), { immediate: true })
const pretty = (v: unknown) => JSON.stringify(v, null, 2)

/** Dependencies as the server-built manifest states them; nothing is assumed when it is absent. */
const deps = computed(() => {
  const m = p.value?.manifest
  if (!m) return null
  const d = (m as Record<string, unknown>).dependencies
  if (Array.isArray(d)) return d.length ? d.map(String).join(', ') : 'none'
  return 'not listed in the manifest'
})
const generatable = computed(() => !!p.value && ['spec_ready', 'generation_failed', 'static_failed'].includes(p.value.stage))
const aiAllowed = computed(() => b.req?.ai_mode === 'allowed')
const registerable = computed(() => !!p.value && p.value.stage === 'static_passed' && !p.value.registry_plugin_id)
const registerWhy = computed(() => {
  if (!auth.isAdmin) return 'Only an admin can register a generated plugin as a registry draft.'
  if (!p.value) return ''
  if (p.value.registry_plugin_id) return 'Already registered as a draft.'
  if (p.value.stage !== 'static_passed') return 'Only a package that passed static validation can be registered.'
  return ''
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <section v-if="b.req?.plugin_proposals.length" class="flex flex-col gap-1.5" aria-label="Plugin proposals">
      <span class="label">Plugin proposals</span>
      <div class="flex flex-wrap gap-1.5">
        <button v-for="x in b.req.plugin_proposals" :key="x.id" type="button" class="chip" :class="{ '!bg-accent-soft !text-accent': p?.id === x.id }" :aria-current="p?.id === x.id || undefined" @click="b.openPlugin(x.id)">
          {{ x.plugin_id || x.gap_key }} r{{ x.revision }} · {{ stageText(x.stage) }}
        </button>
      </div>
    </section>

    <StateNote :state="b.plugin" what="the plugin proposal" :idle-text="b.req ? 'No plugin proposal. A capability gap in Discovery can be specified here.' : 'Resolve a requirement first.'" @retry="p && b.openPlugin(p.id)">
      <template v-if="p">
        <!-- stage and safety -->
        <div class="flex flex-col gap-1.5" data-test="plugin">
          <div class="flex flex-wrap items-center gap-2">
            <span class="ms text-[22px] text-text2">extension</span>
            <span class="min-w-0 flex-1 truncate text-[1.02em] font-[680]">{{ p.spec.name }} <span class="font-mono text-[.8em] text-text2">{{ p.spec.plugin_id }}@{{ p.spec.version }}</span></span>
            <span class="text-[.82em] font-semibold" :style="{ color: stageColor(p.stage) }" data-test="stage">{{ stageText(p.stage) }}</span>
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[.74em] text-text2">
            <span>Gap {{ p.gap_key }} · revision {{ p.revision }}</span>
            <span>Created {{ fmtTime(p.created_at) }}</span>
            <span v-if="p.error_code" class="text-bad">Error {{ p.error_code }}</span>
          </div>
          <div class="flex flex-col gap-1 rounded-r2 px-3 py-2.5 text-[.8em]" style="background: color-mix(in oklch, var(--warn) 10%, transparent)" data-test="blocked">
            <span class="font-[640]">Generated code is never executed here.</span>
            <span data-test="sandbox">Sandbox ({{ p.sandbox.required_isolation }}): {{ p.sandbox.available ? 'available' : 'not available' }} — {{ p.sandbox.reason }}</span>
            <span data-test="exec-tests">Executable tests: {{ p.static_report?.executable_tests ?? 'blocked' }}<template v-if="p.static_report"> ({{ p.static_report.executable_tests_reason }})</template><template v-else> (no static report yet)</template></span>
            <ul class="m-0 flex flex-col gap-0.5 pl-4 text-text2" data-test="blocked-reasons">
              <li v-for="r in p.blocked_reasons" :key="r">{{ r }}</li>
            </ul>
          </div>
        </div>

        <!-- actions -->
        <div class="flex flex-wrap items-center gap-2">
          <button v-if="generatable" type="button" class="btn btn-primary" :disabled="b.busy || !aiAllowed" data-test="generate" :aria-describedby="aiAllowed ? undefined : 'bld-gen-why'" @click="b.generate()">
            <span class="ms text-[18px]">auto_awesome</span>Generate code with AI
          </button>
          <span v-if="generatable && !aiAllowed" id="bld-gen-why" class="text-[.74em] text-text2">AI is off for this requirement. Resolve it again with “Allow AI” on to generate.</span>
          <button type="button" class="btn btn-quiet" :disabled="!auth.isAdmin || !registerable || b.busy" :aria-describedby="registerWhy ? 'bld-reg-why' : undefined" data-test="register" @click="b.register()">
            <span class="ms text-[18px]">inventory_2</span>Register as draft
          </button>
          <span v-if="registerWhy" id="bld-reg-why" class="text-[.74em] text-text2" data-test="register-why">{{ registerWhy }}</span>
        </div>

        <!-- registry -->
        <dl class="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[.8em]" data-test="registry">
          <dt class="text-text2">Registry</dt><dd class="m-0 font-mono">{{ p.registry_plugin_id ? `${p.registry_plugin_id}@${textOr(p.registry_version)}` : 'not registered' }}</dd>
          <dt class="text-text2">Lifecycle</dt><dd class="m-0">{{ textOr(p.registry_lifecycle) }}</dd>
          <dt class="text-text2">Bundle</dt><dd class="m-0 font-mono">{{ p.bundle_sha256 ? `${p.bundle_sha256} · ${p.bundle_bytes ?? 'unknown'} bytes` : 'not built' }}</dd>
          <dt class="text-text2">Report verified</dt><dd class="m-0">{{ p.static_report_verified == null ? 'unknown' : p.static_report_verified ? 'yes' : 'no' }}</dd>
        </dl>

        <!-- spec -->
        <section class="flex flex-col gap-2" aria-label="Specification" data-test="spec">
          <span class="label">Specification</span>
          <p class="m-0 text-[.84em]">{{ p.spec.description }}</p>
          <dl class="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[.8em]">
            <dt class="text-text2">Capabilities</dt><dd class="m-0 font-mono">{{ p.spec.capabilities.join(', ') }}</dd>
            <dt class="text-text2">Category</dt><dd class="m-0">{{ p.spec.category }}</dd>
            <dt class="text-text2">Permissions</dt><dd class="m-0" data-field="permissions">{{ p.spec.permissions?.length ? p.spec.permissions.join(', ') : 'none' }}</dd>
            <dt class="text-text2">Side effect · network · filesystem</dt><dd class="m-0">{{ p.spec.side_effect }} · {{ p.spec.network }} · {{ p.spec.filesystem }}</dd>
            <template v-if="p.spec.limits">
              <dt class="text-text2">Limits</dt>
              <dd class="m-0">{{ p.spec.limits.timeout_seconds }} s timeout · {{ p.spec.limits.cpu_seconds }} s CPU · {{ p.spec.limits.memory_mb }} MB · in ≤ {{ p.spec.limits.max_input_bytes.toLocaleString('en-US') }} B · out ≤ {{ p.spec.limits.max_output_bytes.toLocaleString('en-US') }} B</dd>
            </template>
            <dt class="text-text2">Searched</dt><dd class="m-0">{{ p.spec.searched?.length ? p.spec.searched.join(', ') : 'nothing recorded' }}</dd>
            <dt class="text-text2">Composition considered</dt><dd class="m-0">{{ p.spec.composition_considered || 'not recorded' }}</dd>
            <dt class="text-text2">Rationale</dt><dd class="m-0">{{ p.spec.rationale }}</dd>
          </dl>
          <span class="label mt-1">Acceptance criteria</span>
          <ol class="m-0 flex flex-col gap-0.5 pl-5 text-[.82em]">
            <li v-for="(c, i) in p.spec.acceptance_criteria" :key="i">{{ c }}</li>
          </ol>
          <span class="label mt-1">Examples ({{ p.spec.examples.length }})</span>
          <details v-for="e in p.spec.examples" :key="e.name" class="text-[.8em]">
            <summary class="cursor-pointer font-mono">{{ e.name }}<template v-if="e.expect_error"> · expects error {{ e.expect_error }}</template></summary>
            <CodeViewer class="mt-1" :code="pretty({ input: e.input, config: e.config ?? {}, expect: e.expect ?? null, expect_error: e.expect_error ?? null })" :label="`Example ${e.name}`" max-height="200px" />
          </details>
          <details class="text-[.8em]">
            <summary class="cursor-pointer text-text2">Input, output and config schemas</summary>
            <CodeViewer class="mt-1" :code="pretty({ input_schema: p.spec.input_schema, output_schema: p.spec.output_schema, config_schema: p.spec.config_schema ?? null })" label="Schemas" max-height="260px" />
          </details>
        </section>

        <!-- source -->
        <section class="flex flex-col gap-1.5" aria-label="Generated source" data-test="source">
          <span class="label">Source (read-only · never executed)</span>
          <span v-if="!files.length" class="text-[.8em] text-text2">No code generated yet.</span>
          <template v-else>
            <div v-roving role="tablist" aria-label="Files" class="flex flex-wrap gap-1">
              <button v-for="f in files" :key="f" type="button" role="tab" class="chip font-mono" :class="{ '!bg-accent-soft !text-accent': file === f }" :aria-selected="file === f" @click="file = f">{{ f }}</button>
            </div>
            <CodeViewer v-if="file && p.files" :code="p.files[file] ?? ''" :label="`Source of ${file} (read-only)`" />
            <span class="text-[.74em] text-text2">Tests: {{ tests.length ? tests.join(', ') : 'no test files' }} · Dependencies: {{ deps ?? 'unknown (no manifest yet)' }}</span>
          </template>
        </section>

        <!-- manifest -->
        <section class="flex flex-col gap-1.5" aria-label="Manifest">
          <span class="label">Manifest (server-built)</span>
          <span v-if="!p.manifest" class="text-[.8em] text-text2">No manifest yet.</span>
          <CodeViewer v-else :code="pretty(p.manifest)" label="Manifest" max-height="240px" />
        </section>

        <!-- static validation -->
        <section class="flex flex-col gap-1.5" aria-label="Static validation" data-test="static">
          <span class="label">Static validation</span>
          <span v-if="!p.static_report" class="text-[.8em] text-text2">Not run yet: it runs after generation.</span>
          <template v-else>
            <span class="text-[.82em] font-[620]" :class="p.static_report.passed ? 'text-ok' : 'text-bad'">{{ p.static_report.passed ? 'Every check that ran passed' : 'Not passed' }} · v{{ p.static_report.version }}</span>
            <ul class="m-0 flex list-none flex-col overflow-hidden rounded-r2 bg-fill p-0 text-[.78em]">
              <li v-for="c in p.static_report.checks" :key="c.name" class="flex flex-col gap-0.5 border-b border-sep px-2.5 py-1.5 last:border-b-0" :data-check="c.name">
                <span class="flex items-center gap-2">
                  <span class="ms text-[16px]" :style="{ color: checkMeta(c.status).c }" aria-hidden="true">{{ checkMeta(c.status).i }}</span>
                  <span class="flex-1 font-mono">{{ c.name }}</span>
                  <span class="font-semibold" :style="{ color: checkMeta(c.status).c }">{{ checkMeta(c.status).l }}</span>
                </span>
                <span v-for="(x, i) in c.problems ?? []" :key="i" class="pl-6 text-text2"><span class="font-mono">{{ x.code }}</span> {{ x.message }}<template v-if="x.path"> · {{ x.path }}<template v-if="x.line != null">:{{ x.line }}</template></template></span>
              </li>
            </ul>
          </template>
        </section>

        <details v-if="p.provenance" class="text-[.8em]">
          <summary class="cursor-pointer text-text2">Provenance</summary>
          <CodeViewer class="mt-1" :code="pretty(p.provenance)" label="Provenance" max-height="220px" />
        </details>
      </template>
    </StateNote>
  </div>
</template>
