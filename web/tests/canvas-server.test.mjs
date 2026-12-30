import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  createModelApiPayload,
  createModelRegistry,
  handleOrcaOpenRequest,
} from '../../.github/extensions/stl-canvas/canvas-server-helpers.mjs'
import { validateOrcaModelPath } from '../../.github/extensions/stl-canvas/orca-launcher.mjs'

test('model registry serves the explicitly selected external file and catalog files', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'canvas-registry-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const catalog = join(root, 'catalog')
  const models = join(catalog, 'models')
  const external = join(root, 'external')
  mkdirSync(models, { recursive: true })
  mkdirSync(external)
  const selected = join(external, 'selected.3mf')
  writeFileSync(selected, 'external')
  writeFileSync(join(models, 'selected.3mf'), 'catalog')
  writeFileSync(join(models, 'other.stl'), 'mesh')

  const registry = createModelRegistry(catalog, selected)
  assert.deepEqual(registry.files(), ['other.stl', 'selected.3mf'])
  assert.equal(registry.pathFor('selected.3mf'), selected)
  assert.equal(registry.pathFor('other.stl'), join(models, 'other.stl'))
  assert.match(registry.versions()['selected.3mf'], /:8$/)
})

test('model registry lists an external selection when the catalog has no models directory', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'canvas-registry-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const selected = join(root, 'selected.3mf')
  writeFileSync(selected, 'mesh')
  const registry = createModelRegistry(join(root, 'catalog'), selected)
  assert.deepEqual(registry.files(), ['selected.3mf'])
  assert.equal(registry.pathFor('selected.3mf'), selected)
})

test('model API payload preserves project print metadata for the canvas', () => {
  const payload = createModelApiPayload({
    requested: 'ghouls-grip-print.3mf',
    resolved: String.raw`D:\models\ghouls-grip-print.3mf`,
    parsed: {
      format: '3mf',
      facets: 12,
      triangles: [[[0, 0, 0], [1, 0, 0], [0, 1, 0]]],
      triangleColors: ['#202124'],
      plates: [],
      projectMetadata: {
        estimatedPrintTimeSeconds: '88554',
        filamentUsageGrams: '521.72',
      },
    },
    content: '',
    mtime: '123:456',
  })

  assert.deepEqual(payload.projectMetadata, {
    estimatedPrintTimeSeconds: '88554',
    filamentUsageGrams: '521.72',
  })
  assert.equal(payload.modelPath, String.raw`D:\models\ghouls-grip-print.3mf`)
})

test('model API keeps every plate with its baked grid transforms and project totals', () => {
  const plates = [
    { id: '1', triangles: [[[0, 0, 0], [100, 0, 0], [0, 100, 0]]], triangleColors: ['#202124'] },
    { id: '2', triangles: [[[300, 0, 0], [400, 0, 0], [300, 100, 0]]], triangleColors: ['#202124'] },
  ]
  const projectMetadata = {
    plateCount: '2',
    estimatedPrintTimeSeconds: '88554',
    filamentUsageGrams: '521.72',
    supportFilamentGrams: '55.09',
    filamentUsageMillimeters: '174923.38',
  }
  const payload = createModelApiPayload({
    requested: 'project.3mf',
    resolved: String.raw`D:\models\project.3mf`,
    parsed: {
      format: '3mf',
      triangles: plates.flatMap((plate) => plate.triangles),
      triangleColors: plates.flatMap((plate) => plate.triangleColors),
      plates,
      projectMetadata,
    },
    mtime: '123:456',
  })
  assert.equal(payload.plates, plates)
  assert.equal(payload.projectMetadata, projectMetadata)
  assert.equal(payload.triangles.length, 2)
  assert.equal(payload.stats.plates, undefined)
})

test('Orca endpoint accepts JSON and launches the exact current model path', async (t) => {
  const expectedPath = String.raw`D:\Print Projects\Ghoul's Grip\black plate.3mf`
  let launchedPath = ''
  const server = createServer((req, res) => handleOrcaOpenRequest(req, res, {
    defaultModelPath: String.raw`D:\models\fallback.3mf`,
    expectedNonce: 'server-nonce',
    validate: (modelPath) => modelPath,
    launch: async (modelPath) => {
      launchedPath = modelPath
      return String.raw`C:\Program Files\OrcaSlicer\orca-slicer.exe`
    },
  }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { port } = server.address()

  const response = await fetch(`http://127.0.0.1:${port}/api/open-in-orca`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modelPath: expectedPath, nonce: 'server-nonce' }),
  })

  assert.equal(response.status, 200)
  assert.equal(launchedPath, expectedPath)
  assert.deepEqual(await response.json(), {
    ok: true,
    executable: String.raw`C:\Program Files\OrcaSlicer\orca-slicer.exe`,
    file: expectedPath,
  })
})

test('Orca endpoint rejects a nonce mismatch before validation or launch', async (t) => {
  let validationCalls = 0
  let launchCalls = 0
  const server = createServer((req, res) => handleOrcaOpenRequest(req, res, {
    defaultModelPath: String.raw`D:\models\fallback.3mf`,
    expectedNonce: 'server-nonce',
    validate: () => {
      validationCalls += 1
      return ''
    },
    launch: async () => {
      launchCalls += 1
      return ''
    },
  }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { port } = server.address()

  const response = await fetch(`http://127.0.0.1:${port}/api/open-in-orca`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      modelPath: String.raw`D:\models\fallback.3mf`,
      nonce: 'wrong-nonce',
    }),
  })

  assert.equal(response.status, 403)
  assert.equal(validationCalls, 0)
  assert.equal(launchCalls, 0)
  assert.deepEqual(await response.json(), {
    ok: false,
    error: 'Forbidden',
  })
})

test('Orca endpoint launches the selected external 3MF but rejects other external paths', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'canvas-orca-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const catalog = join(root, 'catalog')
  mkdirSync(catalog)
  const selected = join(root, 'selected.3mf')
  const other = join(root, 'other.3mf')
  const catalogModel = join(catalog, 'catalog.3mf')
  for (const file of [selected, other, catalogModel]) writeFileSync(file, 'model')
  const launched = []
  const server = createServer((req, res) => handleOrcaOpenRequest(req, res, {
    defaultModelPath: selected,
    expectedNonce: 'server-nonce',
    validate: (modelPath) => validateOrcaModelPath(modelPath, catalog, { trustedModelPath: selected }),
    launch: async (modelPath) => {
      launched.push(modelPath)
      return 'opener'
    },
  }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { port } = server.address()

  for (const [modelPath, status] of [[selected, 200], [catalogModel, 200], [other, 500]]) {
    const response = await fetch(`http://127.0.0.1:${port}/api/open-in-orca`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelPath, nonce: 'server-nonce' }),
    })
    assert.equal(response.status, status)
    if (status === 200) assert.equal((await response.json()).file, modelPath)
    else assert.match((await response.json()).error, /outside the current workspace/)
  }
  assert.deepEqual(launched, [selected, catalogModel])
})
