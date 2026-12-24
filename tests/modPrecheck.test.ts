/**
 * modPrecheck.ts 단위 테스트 (변환 전 사전 판별 분류기)
 * 실행: node --import tsx tests/modPrecheck.test.ts
 */
import assert from 'node:assert/strict';
import {
  MOD_PRECHECK_PIPELINE,
  MOD_PRECHECK_TIERS,
  classifyModPath,
  summarizeModPrecheck,
} from '../src/utils/modPrecheck';

let pass = 0;
let fail = 0;
const failures: Array<{ name: string; msg: string }> = [];

function test(name: string, fn: () => void): void {
  try {
    fn();
    pass += 1;
    console.log(`  [PASS] ${name}`);
  } catch (e) {
    fail += 1;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push({ name, msg });
    console.log(`  [FAIL] ${name} — ${msg}`);
  }
}

test('3D: .obj → UNSUPPORTED_SKIP / 3D_MODEL', () => {
  const r = classifyModPath('assets/mymod/models/entity/dragon.obj');
  assert.equal(r.tier, 'UNSUPPORTED_SKIP');
  assert.equal(r.reason, '3D_MODEL');
});

test('3D: .gltf → UNSUPPORTED_SKIP', () => {
  assert.equal(classifyModPath('assets/mymod/geo/dragon.gltf').tier, 'UNSUPPORTED_SKIP');
});

test('3D: .glb → UNSUPPORTED_SKIP', () => {
  assert.equal(classifyModPath('assets/mymod/dragon.glb').tier, 'UNSUPPORTED_SKIP');
});

test('3D: .bbmodel → UNSUPPORTED_SKIP', () => {
  assert.equal(classifyModPath('assets/mymod/models/dragon.bbmodel').tier, 'UNSUPPORTED_SKIP');
});

test('3D: GeckoLib (.geo.json) → UNSUPPORTED_SKIP', () => {
  const r = classifyModPath('assets/mymod/geo/dragon.geo.json');
  assert.equal(r.tier, 'UNSUPPORTED_SKIP');
  assert.equal(r.reason, '3D_MODEL');
});

test('3D: geckolib 경로 → UNSUPPORTED_SKIP', () => {
  assert.equal(classifyModPath('software/bernie/geckolib/GeckoLib.class').tier, 'UNSUPPORTED_SKIP');
});

test('셰이더: .fsh / .vsh / .glsl → UNSUPPORTED_SKIP / SHADER', () => {
  for (const p of ['assets/mymod/shaders/a.fsh', 'assets/mymod/shaders/b.vsh', 'assets/mymod/shader/c.glsl']) {
    const r = classifyModPath(p);
    assert.equal(r.tier, 'UNSUPPORTED_SKIP', p);
    assert.equal(r.reason, 'SHADER', p);
  }
});

test('셰이더: Iris / Sodium 경로 → UNSUPPORTED_SKIP', () => {
  assert.equal(classifyModPath('assets/iris/config.txt').tier, 'UNSUPPORTED_SKIP');
  assert.equal(classifyModPath('assets/sodium/options.json').tier, 'UNSUPPORTED_SKIP');
});

test('네이티브: .dll / .so / .dylib → UNSUPPORTED_SKIP / NATIVE_LIB', () => {
  for (const p of ['natives/windows/x64/foo.dll', 'lib/x86_64/libfoo.so', 'lib/macos/libfoo.dylib']) {
    const r = classifyModPath(p);
    assert.equal(r.tier, 'UNSUPPORTED_SKIP', p);
    assert.equal(r.reason, 'NATIVE_LIB', p);
  }
});

test('우선순위: 네이티브 .dll 이 assets/shader 경로보다 먼저 → NATIVE_LIB', () => {
  assert.equal(classifyModPath('natives/shaders/foo.dll').reason, 'NATIVE_LIB');
});

test('Java .class → PARTIAL_BEST_EFFORT / JAVA_CODE', () => {
  const r = classifyModPath('com/example/mymod/MyMod.class');
  assert.equal(r.tier, 'PARTIAL_BEST_EFFORT');
  assert.equal(r.reason, 'JAVA_CODE');
});

test('Mixin .mixins.json → PARTIAL_BEST_EFFORT / MIXIN', () => {
  const r = classifyModPath('mymod.mixins.json');
  assert.equal(r.tier, 'PARTIAL_BEST_EFFORT');
  assert.equal(r.reason, 'MIXIN');
});

test('중첩 jar → PARTIAL_BEST_EFFORT', () => {
  assert.equal(classifyModPath('META-INF/jars/library.jar').tier, 'PARTIAL_BEST_EFFORT');
});

test('텍스처 .png / 언어 .lang / 사운드 .ogg → SUPPORTED', () => {
  for (const p of ['assets/mymod/textures/block/a.png', 'assets/mymod/lang/ko_kr.lang', 'assets/mymod/sounds/a.ogg']) {
    const r = classifyModPath(p);
    assert.equal(r.tier, 'SUPPORTED', p);
    assert.equal(r.reason, 'ASSET', p);
  }
});

test('레시피/모델 JSON·pack.mcmeta → SUPPORTED', () => {
  assert.equal(classifyModPath('data/mymod/recipe/apple.json').tier, 'SUPPORTED');
  assert.equal(classifyModPath('pack.mcmeta').tier, 'SUPPORTED');
});

test('Windows 경로 구분자(\\\\) 도 정규화', () => {
  assert.equal(classifyModPath('assets\\mymod\\textures\\a.gltf').tier, 'UNSUPPORTED_SKIP');
});

test('summarize: 모두 SUPPORTED → SUPPORTED', () => {
  const s = summarizeModPrecheck([{ path: 'pack.mcmeta' }, { path: 'assets/a.png' }]);
  assert.equal(s.tier, 'SUPPORTED');
  assert.equal(s.skipped.length, 0);
  assert.equal(s.savedFiles, 0);
});

test('summarize: 3D/셰이더/네이티브 + 자산 섞임 → PARTIAL_BEST_EFFORT + 건너뛴 수', () => {
  const s = summarizeModPrecheck([
    { path: 'assets/a.png' },
    { path: 'models/dragon.gltf' },
    { path: 'models/dragon.bbmodel' },
    { path: 'shaders/a.fsh' },
    { path: 'natives/a.dll' },
    { path: 'com/a/B.class' },
  ]);
  assert.equal(s.tier, 'PARTIAL_BEST_EFFORT');
  assert.equal(s.counts.UNSUPPORTED_SKIP, 4);
  assert.equal(s.counts.PARTIAL_BEST_EFFORT, 1);
  assert.equal(s.counts.SUPPORTED, 1);
  assert.equal(s.savedFiles, 4);
  assert.ok(s.line.includes('3D 2'));
  assert.ok(s.line.includes('셰이더 1'));
  assert.ok(s.line.includes('네이티브 1'));
  assert.ok(s.line.includes('4개 즉시 건너뜀'));
});

test('summarize: 전부 UNSUPPORTED_SKIP → UNSUPPORTED_SKIP', () => {
  const s = summarizeModPrecheck([{ path: 'a.gltf' }, { path: 'b.dll' }]);
  assert.equal(s.tier, 'UNSUPPORTED_SKIP');
  assert.equal(s.savedFiles, 2);
});

test('summarize: 빈 목록 → UNSUPPORTED_SKIP (안전)', () => {
  assert.equal(summarizeModPrecheck([]).tier, 'UNSUPPORTED_SKIP');
});

test('3단계 라벨 모두 존재', () => {
  assert.equal(MOD_PRECHECK_TIERS.UNSUPPORTED_SKIP.label, 'UNSUPPORTED_SKIP');
  assert.equal(MOD_PRECHECK_TIERS.PARTIAL_BEST_EFFORT.label, 'PARTIAL_BEST_EFFORT');
  assert.equal(MOD_PRECHECK_TIERS.SUPPORTED.label, 'SUPPORTED');
  assert.ok(MOD_PRECHECK_TIERS.UNSUPPORTED_SKIP.detail.includes('GeckoLib'));
  assert.ok(MOD_PRECHECK_TIERS.UNSUPPORTED_SKIP.detail.includes('Iris'));
});

test('파이프라인 5단계 (scan→classify→chunk→process→merge_verify)', () => {
  assert.deepEqual(MOD_PRECHECK_PIPELINE.map((s) => s.title), ['scan', 'classify', 'chunk', 'process', 'merge_verify']);
});

console.log('\n==========================================');
console.log(`MOD PRECHECK RESULT: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
console.log('==========================================');
if (failures.length > 0) {
  for (const f of failures) console.log(` - ${f.name}: ${f.msg}`);
}
process.exit(fail > 0 ? 1 : 0);
