// Verify the same language set before building either preview.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const path = require('node:path')
const languages = ['de', 'es', 'fr', 'ja', 'pt', 'zh']

function android(code) {
  const file = path.join(__dirname, 'android/res', code ? 'values-' + code : 'values', 'strings.xml')
  const keys = new Set()
  for (const [, key, value] of fs.readFileSync(file, 'utf8').matchAll(/<string name="([^"]+)"[^>]*>(.*?)<\/string>/gs)) {
    assert(!keys.has(key), 'Duplicate Android string: ' + key)
    assert(value.replaceAll('"', '').trim(), 'Empty Android string: ' + key)
    keys.add(key)
  }
  return [...keys].sort()
}

const original = android('')
assert(original.length > 0)
for (const code of ['ru', ...languages]) assert.deepEqual(android(code), original, 'Android ' + code)

const folder = path.join(__dirname, 'ios/Sources')
const strings = require('./ios/Sources/Translations.json')
const labels = new Set()
for (const file of fs.readdirSync(folder).filter(name => name.endsWith('.swift'))) {
  const source = fs.readFileSync(path.join(folder, file), 'utf8')
  for (const [, ru, en] of source.matchAll(/\bL\("([^"]*)",\s*"([^"]*)"\)/g)) {
    assert(ru.trim() && en.trim(), file)
    labels.add(en)
  }
}
assert.deepEqual(Object.keys(strings).sort(), languages)
for (const code of languages) {
  assert.deepEqual(Object.keys(strings[code]).sort(), [...labels].sort(), 'iOS ' + code)
  for (const key of labels) {
    const value = strings[code][key]
    assert(value.trim(), code + ': ' + key)
    assert.equal(value.includes('{n}'), key.includes('{n}'), code + ': ' + key)
  }
}
console.log('8 languages checked. Android:', original.length, 'iOS:', labels.size)
