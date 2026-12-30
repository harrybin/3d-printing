import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

import {
  createModelApiPayload,
  createModelRegistry,
  handleOrcaOpenRequest,
} from '../../.github/extensions/stl-canvas/canvas-server-helpers.mjs'

function storedZip(entries) {
  const local = []
  const central = []
  let offset = 0
  for (const [name, content] of Object.entries(entries)) {
    const filename = Buffer.from(name)
    const data = Buffer.from(content)
    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt32LE(data.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(filename.length, 26)
    const directory = Buffer.alloc(46)
    directory.writeUInt32LE(0x02014b50, 0)
    directory.writeUInt32LE(data.length, 20)
    directory.writeUInt32LE(data.length, 24)
    directory.writeUInt16LE(filename.length, 28)
    directory.writeUInt32LE(offset, 42)
    local.push(header, filename, data)
    central.push(directory, filename)
    offset += header.length + filename.length + data.length
  }
  const centralData = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(entries).length, 8)
  end.writeUInt16LE(Object.keys(entries).length, 10)
  end.writeUInt32LE(centralData.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, centralData, end])
}

test('extension read_stats and model API decode 3MF metadata through the actual archive path', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'canvas-metadata-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'models'))
  const model = join(root, 'fixture.3mf')
  const geometry = (size) => `<model><resources><object id="1"><mesh><vertices>
    <vertex x="0" y="0" z="0"/><vertex x="${size}" y="0" z="0"/><vertex x="0" y="1" z="0"/>
    </vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build></build></model>`
  writeFileSync(model, storedZip({
    '3D/3dmodel.model': geometry(1),
    'Metadata/ghouls_grip_print_metadata.xml': `<config><metadata name="plateDetails" value="[{&quot;name&quot;:&quot;Plate 1&quot;,&quot;filamentUsageGrams&quot;:&quot;12.5&quot;,&quot;status&quot;:&quot;not-verified&quot;}]"/></config>`,
  }))
  const replacement = storedZip({
    '3D/3dmodel.model': geometry(3),
    'Metadata/ghouls_grip_print_metadata.xml': `<config><metadata name="plateDetails" value="[{&quot;filamentUsageGrams&quot;:&quot;7.5&quot;}]"/></config>`,
  }).toString('base64')
  const nativeModel = join(root, 'native.3mf')
  writeFileSync(nativeModel, storedZip({
    '3D/3dmodel.model': '<model><resources></resources><build></build></model>',
    'Metadata/model_settings.config': '<config><plate><metadata key="plater_id" value="1"/></plate></config>',
    'Metadata/slice_info.config': `<config><plate><metadata key="index" value="1"/>
      <metadata key="prediction" value="120"/><metadata key="weight" value="3"/>
      <filament used_m="1" used_g="3"/><warning msg="support error"/></plate></config>`,
  }))
  const mockSdk = `export const createCanvas = (config) => config;
    export const joinSession = async ({ canvases }) => { globalThis.testCanvas = canvases[0] };
    export class CanvasError extends Error {}`
  const loader = join(root, 'loader.mjs')
  writeFileSync(loader, `export async function resolve(specifier, context, next) {
    if (specifier === '@github/copilot-sdk/extension') return { url: ${JSON.stringify(`data:text/javascript,${encodeURIComponent(mockSdk)}`)}, shortCircuit: true };
    return next(specifier, context);
  }`)
  const script = join(root, 'check.mjs')
  const extension = new URL('../../.github/extensions/stl-canvas/extension.mjs', import.meta.url).href
  writeFileSync(script, `import assert from 'node:assert/strict';
    import { writeFileSync } from 'node:fs';
    await import(${JSON.stringify(extension)});
    const canvas = globalThis.testCanvas;
    const stats = await canvas.actions.find((action) => action.name === 'read_stats').handler({ input: { stlPath: ${JSON.stringify(model)} } });
    assert.equal(JSON.parse(stats.projectMetadata.plateDetails)[0].filamentUsageGrams, '12.5');
    const native = await canvas.actions.find((action) => action.name === 'read_stats').handler({ input: { stlPath: ${JSON.stringify(nativeModel)} } });
    assert.equal(native.projectMetadata.filamentUsageGrams, 3);
    assert.equal(native.projectMetadata.status, 'not-verified');
    const opened = await canvas.open({ input: { stlPath: ${JSON.stringify(model)} }, instanceId: 'test' });
    try {
      const response = await fetch(new URL('/api/model?file=fixture.3mf', opened.url));
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert.equal(JSON.parse(payload.projectMetadata.plateDetails)[0].filamentUsageGrams, '12.5');
      assert.equal(payload.stats.bounds.size.x, 1);
      writeFileSync(${JSON.stringify(model)}, Buffer.from(${JSON.stringify(replacement)}, 'base64'));
      const updatedResponse = await fetch(new URL('/api/model?file=fixture.3mf', opened.url));
      const updated = await updatedResponse.json();
      assert.equal(updated.stats.bounds.size.x, 3);
      assert.equal(JSON.parse(updated.projectMetadata.plateDetails)[0].filamentUsageGrams, '7.5');
      assert.notEqual(updated.mtime, payload.mtime);
    } finally { await canvas.onClose({ instanceId: 'test' }) }`)
  const result = spawnSync(process.execPath, ['--experimental-loader', pathToFileURL(loader).href, script], {
    encoding: 'utf8',
    env: { ...process.env, CATALOG_ROOT: root },
    timeout: 30000,
  })
  assert.equal(result.status, 0, `${result.error || ''}\n${result.stderr}\n${result.stdout}`)
})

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
