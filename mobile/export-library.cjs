// Local Preview utility. Only the allowlisted metadata leaves the desktop index.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const MB = 1024 * 1024

function label(value, limit, fallback) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text || /[\\\0-\x1f]|file:|:\/\/|[a-z]:\/|^(?:~?\/|\.\.\/)/i.test(text)) return fallback
  return text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '')
}
function track(row) {
  const valid = n => Number.isInteger(n) && n > 0 && n <= 2147483647
  const item = {}
  if (valid(row.setId)) {
    item.setId = row.setId
    if (valid(row.mapId)) item.mapId = row.mapId
  }
  item.title = label(row.titleUnicode,300) || label(row.title,300)
  item.artist = label(row.artistUnicode,300) || label(row.artist,300)
  if (!item.setId && !(item.title && item.artist)) return null
  item.title ||= 'osu! #' + item.setId
  item.artist ||= '—'
  return item
}

function encode(index, backup) {
  assert(Array.isArray(index.tracks) && index.tracks.every(Array.isArray), 'Expected library-v1.json')
  const byAudio = new Map()
  let unresolved = 0
  for (const root of index.tracks) for (const row of root) {
    if (!row?.audio || typeof row.audio !== 'string') continue
    const item = track(row)
    if (item) byAudio.set(row.audio,item)
    else unresolved++
  }
  const lists = []
  function add(name, songs) {
    const kept = songs.filter(Boolean)
    unresolved += songs.length - kept.length
    if (kept.length) lists.push({name, songs:kept})
  }
  add('osu!wave · PC', [...byAudio.values()])
  for (const root of index.collections || []) for (const c of root || []) {
    add('osu! · ' + label(c.name,80,'Collection'), c.songs.map(key => byAudio.get(key)))
  }
  let favorites = []
  if (backup) {
    assert(backup.format === 'osu-wave-data' && backup.version === 1, 'Expected a v1 .wavebackup')
    for (const list of backup.lists) add(label(list.name,90,'Playlist'), list.songs.map(track))
    favorites = backup.favorites.map(track).filter(Boolean)
    unresolved += backup.favorites.length - favorites.length
  }
  const count = lists.reduce((n,list) => n + list.songs.length, favorites.length)
  assert(count > 0, 'No tracks to export')
  assert(count <= 50000 && lists.length <= 3000, 'Preview limit: 50000 entries across 3000 lists')
  const payload = JSON.stringify({format:'osu!wave-library',version:1,lists,favorites})
  assert(Buffer.byteLength(payload) <= 24*MB, 'Mobile export exceeds 24 MiB')
  return {payload, unresolved, tracks:byAudio.size, lists:lists.length, favorites:favorites.length}
}

if (require.main === module) {
  const [index, output, backup] = process.argv.slice(2)
  assert(index && /\.osuwave$/i.test(output || '') && (!backup || /\.wavebackup$/i.test(backup)),
    'Usage: node mobile/export-library.cjs library-v1.json output.osuwave [input.wavebackup]')
  const read = file => JSON.parse(fs.readFileSync(file,'utf8'))
  const {payload,...summary} = encode(read(index),backup && read(backup))
  fs.writeFileSync(output,payload,{flag:'wx',mode:0o600})
  console.log(summary)
}
module.exports = {encode,track}
