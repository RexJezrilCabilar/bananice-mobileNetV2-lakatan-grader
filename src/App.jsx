import { useEffect, useMemo, useRef, useState } from 'react'
import Heatmap from './components/Heatmap.jsx'
import PhotoSlot from './components/PhotoSlot.jsx'
import Predictions from './components/Predictions.jsx'
import StatusBadge from './components/StatusBadge.jsx'
import { analysePair, DISPLAY_SIZE, preparePhoto } from './lib/analysis.js'
import { extractCam } from './lib/cam.js'
import { clearScans, listScans, saveScan } from './lib/historyStore.js'
import { loadModel } from './lib/ort.js'
import { isNativeApp } from './lib/platform.js'
import { clearSample, loadSample, savePhoto } from './lib/sampleStore.js'

const GITHUB_USER = 'RexJezrilCabilar'
const GITHUB_REPO = 'bananice-mobileNetV2-lakatan-grader'
const APK_URL = `https://github.com/${GITHUB_USER}/${GITHUB_REPO}/releases/latest/download/app.apk`
const EMPTY_PHOTOS = { front: null, back: null }
const CLASS_ORDER = ['Reject', 'Extra', 'Class I', 'Class II']
const CLASS_COLORS = { Extra: '#45a66a', 'Class I': '#efc84a', 'Class II': '#a8adb8', Reject: '#e8816c' }
const STEP_TEXT = {
  1: 'Step 1 of 2 · Take or choose the FRONT photo.',
  2: 'Step 2 of 2 · Front photo saved. Now take or choose the BACK photo.',
  3: 'Both photos saved. The averaged result is below. Start a new sample when you are ready.',
}

function setting(key, fallback) {
  const saved = localStorage.getItem(`bananice-${key}`)
  return saved === null ? fallback : saved === 'true'
}

function Icon({ name, size = 20 }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }
  const shapes = {
    scan: <><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M8 12h8" /></>,
    history: <><path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
    stats: <><path d="M4 19V9h4v10M10 19V5h4v14M16 19v-7h4v7" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.4.8l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.4-.8l-1.7.6-1.4-2.4L8 15a8 8 0 0 1 0-1.8l-1.5-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.4-.8l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.4.8l1.7-.6 1.4 2.4-1.5 1.1a8 8 0 0 1 0 1.8Z" /></>,
    camera: <><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13" r="3.5" /></>,
    expand: <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3" /><path d="M8 8 3 3M16 8l5-5M8 16l-5 5M16 16l5 5" /></>,
    share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4" /></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M5 17v3h14v-3" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
    arrow: <path d="m9 18 6-6-6-6" />,
    check: <path d="m5 12 4 4L19 6" />,
  }
  return <svg {...common}>{shapes[name] || null}</svg>
}

function formatPercent(value) {
  return `${(value * 100).toFixed(1)}%`
}

function classSlug(label) {
  return label.toLowerCase().replace(/\s+/g, '-')
}

function makeRecord(result, rawPhotos, sampleNumber, batchNote) {
  const top = result.ranking[0]
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sampleId: sampleNumber,
    batchNote: batchNote.trim(),
    timestamp: Date.now(),
    frontBlob: rawPhotos.front,
    backBlob: rawPhotos.back,
    topClass: top.label,
    averagedConfidence: top.prob,
    classes: result.ranking.map(({ index, label, prob, front, back }) => ({ index, label, prob, front, back })),
  }
}

function ImageThumb({ blob, className = '' }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) return undefined
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])
  return url ? <img className={className} src={url} alt="" /> : <span className={`thumb-placeholder ${className}`} />
}

function formatDateHeading(timestamp) {
  const value = new Date(timestamp)
  const today = new Date()
  const yesterday = new Date()
  today.setHours(0, 0, 0, 0)
  yesterday.setHours(0, 0, 0, 0)
  yesterday.setDate(yesterday.getDate() - 1)
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  if (date.getTime() === today.getTime()) return 'Today'
  if (date.getTime() === yesterday.getTime()) return 'Yesterday'
  return value.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
}

function downloadText(name, content, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function createZip(entries) {
  const encoder = new TextEncoder()
  const localParts = []
  const centralParts = []
  let offset = 0
  const write16 = (view, at, value) => view.setUint16(at, value, true)
  const write32 = (view, at, value) => view.setUint32(at, value, true)

  for (const entry of entries) {
    const name = encoder.encode(entry.name)
    const data = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data
    const checksum = crc32(data)
    const local = new Uint8Array(30 + name.length)
    const localView = new DataView(local.buffer)
    write32(localView, 0, 0x04034b50)
    write16(localView, 4, 20)
    write16(localView, 6, 0x0800)
    write16(localView, 8, 0)
    write16(localView, 12, 0x21)
    write32(localView, 14, checksum)
    write32(localView, 18, data.length)
    write32(localView, 22, data.length)
    write16(localView, 26, name.length)
    local.set(name, 30)
    localParts.push(local, data)

    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    write32(centralView, 0, 0x02014b50)
    write16(centralView, 4, 20)
    write16(centralView, 6, 20)
    write16(centralView, 8, 0x0800)
    write16(centralView, 10, 0)
    write16(centralView, 14, 0x21)
    write32(centralView, 16, checksum)
    write32(centralView, 20, data.length)
    write32(centralView, 24, data.length)
    write16(centralView, 28, name.length)
    write32(centralView, 42, offset)
    central.set(name, 46)
    centralParts.push(central)
    offset += local.length + data.length
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  write32(endView, 0, 0x06054b50)
  write16(endView, 8, entries.length)
  write16(endView, 10, entries.length)
  write32(endView, 12, centralSize)
  write32(endView, 16, offset)
  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' })
}

function toCsv(scans) {
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const header = ['Sample ID', 'Batch note', 'Timestamp', 'Top class', 'Confidence', ...CLASS_ORDER.flatMap((label) => [`${label} average`, `${label} front`, `${label} back`])]
  const rows = scans.map((scan) => {
    const values = [scan.sampleId, scan.batchNote, new Date(scan.timestamp).toISOString(), scan.topClass, scan.averagedConfidence]
    for (const label of CLASS_ORDER) {
      const item = scan.classes.find((entry) => entry.label === label)
      values.push(item?.prob ?? '', item?.front ?? '', item?.back ?? '')
    }
    return values.map(escape).join(',')
  })
  return [header.map(escape).join(','), ...rows].join('\n')
}

export default function App() {
  const [model, setModel] = useState(null)
  const [modelState, setModelState] = useState('loading')
  const [inferenceTimes, setInferenceTimes] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photos, setPhotos] = useState(EMPTY_PHOTOS)
  const [rawPhotos, setRawPhotos] = useState(EMPTY_PHOTOS)
  const [result, setResult] = useState(null)
  const [selectedClass, setSelectedClass] = useState(0)
  const [showHeat, setShowHeat] = useState(true)
  const [opacity, setOpacity] = useState(0.5)
  const [tab, setTab] = useState('scan')
  const [batchNote, setBatchNote] = useState('')
  const [sampleNumber, setSampleNumber] = useState(() => Number(localStorage.getItem('bananice-sample-number')) || 1)
  const [scans, setScans] = useState([])
  const [activeRecordId, setActiveRecordId] = useState('')
  const [autoSave, setAutoSave] = useState(() => setting('auto-save', true))
  const [autoIncrement, setAutoIncrement] = useState(() => setting('auto-increment', true))
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [timeframe, setTimeframe] = useState('7D')
  const [heatmapViewer, setHeatmapViewer] = useState('')
  const [heatmapZoom, setHeatmapZoom] = useState(1)
  const [guideOpen, setGuideOpen] = useState(false)
  const [storageText, setStorageText] = useState('Calculating…')
  const native = isNativeApp()
  const activeSavedId = useRef('')

  const reloadScans = async () => {
    const saved = await listScans()
    setScans(saved)
    return saved
  }

  useEffect(() => {
    let cancelled = false
    async function start() {
      let loaded
      try {
        loaded = await loadModel()
      } catch (err) {
        if (!cancelled) {
          setError(`Could not load the model: ${err.message}`)
          setModelState('error')
        }
        return
      }
      if (cancelled) return
      let restored = EMPTY_PHOTOS
      let restoredRaw = EMPTY_PHOTOS
      let restoredResult = null
      try {
        const [saved, history] = await Promise.all([loadSample(), listScans()])
        if (cancelled) return
        setScans(history)
        if (saved.front) {
          const front = await preparePhoto(saved.front, loaded.config)
          const back = saved.back ? await preparePhoto(saved.back, loaded.config) : null
          restored = { front, back }
          restoredRaw = saved
          if (back) {
            const startedAt = performance.now()
            restoredResult = await analysePair(loaded.session, loaded.config, front, back)
            setInferenceTimes([performance.now() - startedAt])
          }
        }
      } catch (err) {
        console.warn('Could not restore the saved sample or history:', err)
        if (!cancelled) setError(`Could not load saved scans: ${err.message}`)
      }
      if (cancelled) return
      setModel(loaded)
      setPhotos(restored)
      setRawPhotos(restoredRaw)
      setResult(restoredResult)
      if (restoredResult) setSelectedClass(restoredResult.ranking[0].index)
      setModelState('ready')
    }
    start()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function readStorage() {
      try {
        const estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null
        if (cancelled) return
        if (estimate?.usage != null) {
          const mb = estimate.usage / (1024 * 1024)
          setStorageText(`${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`)
        } else {
          const bytes = scans.reduce((sum, scan) => sum + (scan.frontBlob?.size || 0) + (scan.backBlob?.size || 0), 0)
          setStorageText(`${(bytes / (1024 * 1024)).toFixed(1)} MB`)
        }
      } catch (err) {
        setStorageText('Unavailable')
        console.warn('Could not estimate local storage:', err)
      }
    }
    readStorage()
    return () => {
      cancelled = true
    }
  }, [scans])

  const camFront = useMemo(
    () => (result ? extractCam(result.front.cams, result.front.camDims, selectedClass) : null),
    [result, selectedClass],
  )
  const camBack = useMemo(
    () => (result ? extractCam(result.back.cams, result.back.camDims, selectedClass) : null),
    [result, selectedClass],
  )
  const ready = modelState === 'ready'
  const step = !photos.front ? 1 : !photos.back ? 2 : 3
  const showResult = Boolean(result && camFront && camBack && photos.front && photos.back)
  const orderedItems = result
    ? CLASS_ORDER.map((label) => result.ranking.find((item) => item.label === label)).filter(Boolean)
    : []

  async function persistScan(output, sourcePhotos = rawPhotos) {
    if (!sourcePhotos.front || !sourcePhotos.back) return ''
    const record = makeRecord(output, sourcePhotos, sampleNumber, batchNote)
    await saveScan(record)
    const nextScans = await reloadScans()
    setActiveRecordId(record.id)
    activeSavedId.current = record.id
    return nextScans
  }

  async function handlePick(slot, file) {
    if (!model || busy) return
    if (slot === 'back' && !photos.front) return
    setBusy(true)
    setError('')
    setActiveRecordId('')
    activeSavedId.current = ''
    try {
      const photo = await preparePhoto(file, model.config)
      if (slot === 'front') {
        const nextRaw = { front: file, back: null }
        setPhotos({ front: photo, back: null })
        setRawPhotos(nextRaw)
        setResult(null)
        await clearSample()
        await savePhoto('front', file)
        return
      }
      const next = { front: photos.front, back: photo }
      const nextRaw = { ...rawPhotos, back: file }
      setPhotos(next)
      setRawPhotos(nextRaw)
      await savePhoto('back', file)
      const startedAt = performance.now()
      const output = await analysePair(model.session, model.config, next.front, next.back)
      setInferenceTimes((times) => [...times, performance.now() - startedAt].slice(-20))
      setResult(output)
      setSelectedClass(output.ranking[0].index)
      if (autoSave) {
        try {
          await persistScan(output, nextRaw)
        } catch (saveError) {
          setError(`Scan complete, but saving to History failed: ${saveError.message}`)
        }
      }
    } catch (err) {
      setError(`Something went wrong: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleReset() {
    if (busy) return
    setPhotos(EMPTY_PHOTOS)
    setRawPhotos(EMPTY_PHOTOS)
    setResult(null)
    setError('')
    setActiveRecordId('')
    activeSavedId.current = ''
    await clearSample()
    if (autoIncrement) {
      const nextNumber = sampleNumber + 1
      setSampleNumber(nextNumber)
      localStorage.setItem('bananice-sample-number', String(nextNumber))
    }
  }

  async function handleSave() {
    if (!result || !rawPhotos.front || !rawPhotos.back || activeSavedId.current) return
    setError('')
    try {
      await persistScan(result)
    } catch (err) {
      setError(`Could not save this scan: ${err.message}`)
    }
  }

  async function handleOpenHistory(record) {
    if (!model || busy) return
    setBusy(true)
    setError('')
    try {
      const front = await preparePhoto(record.frontBlob, model.config)
      const back = await preparePhoto(record.backBlob, model.config)
      const startedAt = performance.now()
      const output = await analysePair(model.session, model.config, front, back)
      setInferenceTimes((times) => [...times, performance.now() - startedAt].slice(-20))
      setPhotos({ front, back })
      setRawPhotos({ front: record.frontBlob, back: record.backBlob })
      setResult(output)
      setSelectedClass(output.ranking[0].index)
      setSampleNumber(record.sampleId)
      setBatchNote(record.batchNote || '')
      setActiveRecordId(record.id)
      activeSavedId.current = record.id
      setTab('scan')
    } catch (err) {
      setError(`Could not reopen this scan: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function exportCsv() {
    try {
      const current = await listScans()
      downloadText('bananice-scan-history.csv', toCsv(current))
    } catch (err) {
      setError(`Could not export scan history: ${err.message}`)
    }
  }

  async function exportAllData() {
    try {
      const current = await listScans()
      const files = [{ name: 'bananice-scan-history.csv', data: toCsv(current) }]
      const metadata = current.map(({ frontBlob, backBlob, ...record }) => record)
      files.push({ name: 'scans.json', data: JSON.stringify(metadata, null, 2) })
      for (const scan of current) {
        for (const [side, blob] of [['front', scan.frontBlob], ['back', scan.backBlob]]) {
          if (!blob) continue
          const extension = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'img'
          files.push({
            name: `photos/sample-${scan.sampleId}-${scan.id}-${side}.${extension}`,
            data: new Uint8Array(await blob.arrayBuffer()),
          })
        }
      }
      const zip = createZip(files)
      const url = URL.createObjectURL(zip)
      const link = document.createElement('a')
      link.href = url
      link.download = 'bananice-all-data.zip'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setError(`Could not export all data: ${err.message}`)
    }
  }

  async function shareSummary() {
    const top = result?.ranking[0]
    if (!top) return
    const text = `BanaNice Sample #${sampleNumber}${batchNote ? ` · ${batchNote}` : ''}\n${top.label}: ${formatPercent(top.prob)} averaged from front and back photos.`
    try {
      if (navigator.share) await navigator.share({ title: 'BanaNice scan result', text })
      else if (navigator.clipboard) await navigator.clipboard.writeText(text)
      else throw new Error('Sharing is not available on this device.')
    } catch (err) {
      if (err.name !== 'AbortError') setError(`Could not share this result: ${err.message}`)
    }
  }

  function setPreference(name, value, setter) {
    setter(value)
    localStorage.setItem(`bananice-${name}`, String(value))
  }

  async function clearHistory() {
    if (!window.confirm('Clear all saved scans from this device? This cannot be undone.')) return
    try {
      await clearScans()
      setScans([])
      setActiveRecordId('')
      activeSavedId.current = ''
    } catch (err) {
      setError(`Could not clear scan history: ${err.message}`)
    }
  }

  const filteredScans = scans.filter((scan) => {
    const matchesText = `#${scan.sampleId} ${scan.batchNote || ''}`.toLowerCase().includes(search.toLowerCase())
    return matchesText && (filter === 'All' || scan.topClass === filter)
  })
  const groupedScans = filteredScans.reduce((groups, scan) => {
    const heading = formatDateHeading(scan.timestamp)
    if (!groups[heading]) groups[heading] = []
    groups[heading].push(scan)
    return groups
  }, {})

  const now = Date.now()
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const daysInRange = timeframe === 'Today' ? 1 : timeframe === '7D' ? 7 : timeframe === '30D' ? 30 : null
  const rangeStart = daysInRange ? todayStart.getTime() - (daysInRange - 1) * 86400000 : -Infinity
  const statScans = scans.filter((scan) => scan.timestamp >= rangeStart && scan.timestamp <= now)
  const statTotal = statScans.length
  const passed = statScans.filter((scan) => scan.topClass !== 'Reject').length
  const gradeCounts = Object.fromEntries(CLASS_ORDER.map((label) => [label, statScans.filter((scan) => scan.topClass === label).length]))
  const lastSevenDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - (6 - index))
    const end = date.getTime() + 86400000
    return {
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      count: scans.filter((scan) => scan.timestamp >= date.getTime() && scan.timestamp < end).length,
      today: index === 6,
    }
  })
  const maxDaily = Math.max(1, ...lastSevenDays.map((day) => day.count))
  const avgConfidence = statTotal ? statScans.reduce((sum, scan) => sum + scan.averagedConfidence, 0) / statTotal : 0
  const agreements = statScans.filter((scan) => {
    const front = scan.classes.reduce((best, item) => item.front > best.front ? item : best, scan.classes[0])
    const back = scan.classes.reduce((best, item) => item.back > best.back ? item : best, scan.classes[0])
    return front?.label === back?.label
  }).length
  return (
    <div className="app-shell">
      <main className="app-main">
        {tab === 'scan' && (
          <>
            <header className="scan-header">
              <div className="brand-row">
                <h1>BanaNice</h1>
                <div className="header-pills">
                  <StatusBadge modelState={modelState} />
                  <span className="header-count">{showResult ? `Sample #${sampleNumber}` : `${scans.length} Scans`}</span>
                </div>
              </div>
              {!showResult && (
                <p className="intro-copy">
                  Take a front photo and a back photo of the sample. The model checks both on your device and averages the results.
                </p>
              )}
            </header>
            <section className={`step-banner ${step === 3 ? 'is-complete' : ''}`} aria-live="polite">
              <p>{STEP_TEXT[step]}</p>
              <span className="step-progress" style={{ width: `${step === 1 ? 50 : 100}%` }} />
            </section>

            {showResult && (
              <section className="hero-card surface-card">
                <p className="eyebrow">Averaged result · front + back</p>
                <div className="result-ring" style={{ '--ring-progress': `${result.ranking[0].prob * 100}%` }}>
                  <div className="ring-center">
                    <strong>{formatPercent(result.ranking[0].prob)}</strong>
                    <span>{result.ranking[0].label}</span>
                  </div>
                </div>
                <span className="agreement-pill">
                  {result.ranking.reduce((best, item) => item.front > best.front ? item : best, result.ranking[0]).label ===
                  result.ranking.reduce((best, item) => item.back > best.back ? item : best, result.ranking[0]).label
                    ? 'High confidence · Both sides agree'
                    : 'Front & Back differ'}
                </span>
                <button className="button button-primary hero-new" type="button" disabled={busy} onClick={handleReset}>New sample</button>
                <div className="hero-actions">
                  <button className="button button-soft" type="button" disabled={Boolean(activeRecordId)} onClick={handleSave}>
                    <Icon name="download" size={17} /> {activeRecordId ? 'Saved' : 'Save'}
                  </button>
                  <button className="button button-soft" type="button" onClick={shareSummary}><Icon name="share" size={17} /> Share</button>
                </div>
              </section>
            )}

            <div className="photo-grid">
              <PhotoSlot title="Front photo" photo={photos.front} disabled={!ready || busy} onPick={(file) => handlePick('front', file)} onError={setError} />
              <PhotoSlot title="Back photo" photo={photos.back} disabled={!ready || busy || !photos.front} onPick={(file) => handlePick('back', file)} onError={setError} />
            </div>

            {!showResult && (
              <section className="surface-card sample-note-card">
                <label className="sample-input-label" htmlFor="batch-note">Batch / Sample ID <span>(optional)</span></label>
                <input id="batch-note" value={batchNote} onChange={(event) => setBatchNote(event.target.value)} placeholder="e.g. Batch A-14" />
                <div className="quick-tip"><Icon name="info" size={18} /><span><strong>Quick Tip</strong> · Use even lighting on a plain background</span></div>
              </section>
            )}

            {busy && <p className="busy-line" role="status">Working on your scan…</p>}
            {error && <p className="error-message" role="alert">{error}</p>}

            {showResult && (
              <>
                <section className="surface-card heatmaps-card">
                  <div className="section-title-row"><h2>Heatmaps</h2><span className="muted-caption">Tap a class to switch focus</span></div>
                  <div className="heatmap-grid">
                    <figure>
                      <div className="heatmap-frame">
                        <Heatmap viewCanvas={photos.front.viewCanvas} cam={camFront} size={DISPLAY_SIZE} opacity={opacity} showHeat={showHeat} />
                        <button className="expand-button" type="button" aria-label="Expand front heatmap" onClick={() => { setHeatmapZoom(1); setHeatmapViewer('front') }}><Icon name="expand" size={17} /></button>
                      </div>
                      <figcaption>Front heatmap</figcaption>
                    </figure>
                    <figure>
                      <div className="heatmap-frame">
                        <Heatmap viewCanvas={photos.back.viewCanvas} cam={camBack} size={DISPLAY_SIZE} opacity={opacity} showHeat={showHeat} />
                        <button className="expand-button" type="button" aria-label="Expand back heatmap" onClick={() => { setHeatmapZoom(1); setHeatmapViewer('back') }}><Icon name="expand" size={17} /></button>
                      </div>
                      <figcaption>Back heatmap</figcaption>
                    </figure>
                  </div>
                  <div className="heatmap-controls">
                    <label className="check-label"><input type="checkbox" checked={showHeat} onChange={(event) => setShowHeat(event.target.checked)} />Show heatmaps</label>
                    <label className="opacity-control"><span>Opacity</span><input type="range" min="0" max="100" value={Math.round(opacity * 100)} onChange={(event) => setOpacity(Number(event.target.value) / 100)} /></label>
                  </div>
                </section>
                <section className="surface-card breakdown-card">
                  <h2>Class breakdown</h2>
                  <Predictions items={orderedItems} selectedIndex={selectedClass} onSelect={setSelectedClass} />
                  <p className="result-caption">Each chance is the average of the front and back photo probabilities. Tap a class to see its heatmaps.</p>
                  <p className="model-version">Model version: {model?.config?.model_version}</p>
                </section>
              </>
            )}
          </>
        )}

        {tab === 'history' && (
          <section className="tab-content">
            <div className="page-heading">
              <h1>History</h1>
              <button type="button" className="button button-soft" onClick={exportCsv}><Icon name="share" size={17} />Export CSV</button>
            </div>
            <label className="search-field"><Icon name="search" size={20} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search sample or batch ID…" /></label>
            <div className="filter-pills" role="group" aria-label="Filter by grade">
              {['All', 'Extra', 'Class I', 'Class II', 'Reject'].map((name) => <button key={name} type="button" className={filter === name ? 'filter-pill active' : 'filter-pill'} onClick={() => setFilter(name)}>{name}</button>)}
            </div>
            {Object.entries(groupedScans).map(([heading, items]) => (
              <section className="history-group" key={heading}>
                <h2>{heading}</h2>
                {items.map((scan) => {
                  const top = scan.classes.find((entry) => entry.label === scan.topClass)
                  return (
                    <button className="history-card surface-card" type="button" key={scan.id} onClick={() => handleOpenHistory(scan)}>
                      <div className="history-thumbs"><ImageThumb blob={scan.frontBlob} /><ImageThumb blob={scan.backBlob} /></div>
                      <div className="history-info">
                        <div className="history-title"><strong>Sample #{scan.sampleId}{scan.batchNote ? ` · ${scan.batchNote}` : ''}</strong><time>{new Date(scan.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div>
                        <span className={`grade-pill grade-${classSlug(scan.topClass)}`}>{scan.topClass} · {formatPercent(scan.averagedConfidence)}</span>
                        <span className="history-sides">Front {formatPercent(top?.front || 0)} · Back {formatPercent(top?.back || 0)}</span>
                      </div>
                      <Icon name="arrow" size={20} />
                    </button>
                  )
                })}
              </section>
            ))}
            {!filteredScans.length && <div className="empty-state surface-card"><h2>No saved scans yet</h2><p>Completed scans will appear here. Save a result from the Scan tab to keep it on this device.</p></div>}
            {error && <p className="error-message" role="alert">{error}</p>}
          </section>
        )}

        {tab === 'stats' && (
          <section className="tab-content">
            <div className="page-heading"><h1>Stats</h1><div className="segmented-control">{['Today', '7D', '30D', 'All'].map((name) => <button key={name} className={timeframe === name ? 'active' : ''} type="button" onClick={() => setTimeframe(name)}>{name}</button>)}</div></div>
            <div className="kpi-grid">
              <div className="surface-card kpi-card"><span>Total scanned</span><strong>{statTotal}</strong><small>{scans.filter((scan) => scan.timestamp >= todayStart.getTime() && scan.timestamp <= now).length} today</small></div>
              <div className="surface-card kpi-card"><span>Pass rate</span><strong>{statTotal ? `${((passed / statTotal) * 100).toFixed(1)}%` : '—'}</strong><small>Extra · Class I · Class II</small></div>
            </div>
            <section className="surface-card stats-card">
              <h2>Grade distribution</h2>
              <div className="stacked-bar">
                {['Extra', 'Class I', 'Class II', 'Reject'].map((name) => <span key={name} style={{ width: `${statTotal ? (gradeCounts[name] / statTotal) * 100 : 0}%`, background: CLASS_COLORS[name] }} />)}
              </div>
              <div className="legend-list">
                {['Extra', 'Class I', 'Class II', 'Reject'].map((name) => <div className="legend-row" key={name}><span className="legend-label"><i style={{ background: CLASS_COLORS[name] }} />{name}</span><span>{gradeCounts[name]} ({statTotal ? ((gradeCounts[name] / statTotal) * 100).toFixed(1) : '0.0'}%)</span></div>)}
              </div>
            </section>
            <section className="surface-card stats-card daily-card">
              <h2>Daily scans</h2>
              <div className="daily-chart">
                {lastSevenDays.map((day, index) => <div className="daily-column" key={`${day.label}-${index}`}><div className="bar-track"><span className={day.today ? 'daily-bar today' : 'daily-bar'} style={{ height: `${Math.max(4, (day.count / maxDaily) * 100)}%` }} /></div><span className={day.today ? 'today-label' : ''}>{day.today ? 'Today' : day.label}</span></div>)}
              </div>
              <div className="stats-summary">Avg. confidence <strong>{statTotal ? formatPercent(avgConfidence) : '—'}</strong><span>·</span>Side agreement <strong>{statTotal ? `${((agreements / statTotal) * 100).toFixed(0)}%` : '—'}</strong></div>
            </section>
            {!scans.length && <p className="empty-note">Stats are based on scans saved locally on this device.</p>}
            {error && <p className="error-message" role="alert">{error}</p>}
          </section>
        )}

        {tab === 'settings' && (
          <section className="tab-content settings-content">
            <h1>Settings</h1>
            <section className="model-card">
              <div className="section-title-row"><h2>On-device AI model</h2><span className="status-pill"><i />Bundled · Offline</span></div>
              <p className="model-name">{model?.config?.model_version || (modelState === 'loading' ? 'Loading model…' : 'Model unavailable')}</p>
              <p className="model-runtime">Runtime: ONNX Runtime · WASM · Avg. inference {inferenceTimes.length ? `~${Math.round(inferenceTimes.reduce((sum, time) => sum + time, 0) / inferenceTimes.length)} ms` : '—'}</p>
            </section>
            <section className="surface-card settings-card">
              <h2>Capture &amp; grading</h2>
              <label className="setting-row"><span>Auto-save to History</span><input className="switch-input" type="checkbox" checked={autoSave} onChange={(event) => setPreference('auto-save', event.target.checked, setAutoSave)} /></label>
              <label className="setting-row"><span>Auto-increment Sample ID <small>Next: #{sampleNumber}</small></span><input className="switch-input" type="checkbox" checked={autoIncrement} onChange={(event) => setPreference('auto-increment', event.target.checked, setAutoIncrement)} /></label>
              <button className="text-action" type="button" onClick={() => { const value = window.prompt('Set the next sample number:', String(sampleNumber)); if (value !== null && /^\d+$/.test(value) && Number(value) > 0) { const next = Number(value); setSampleNumber(next); localStorage.setItem('bananice-sample-number', String(next)) } }}>Edit next sample number <Icon name="arrow" size={17} /></button>
            </section>
            <section className="surface-card settings-card">
              <h2>Data &amp; storage</h2>
              <div className="setting-row"><span>Local storage</span><span className="setting-value">{storageText} · {scans.length} scans</span></div>
              <button className="text-action" type="button" onClick={exportAllData}>Export All Data (CSV / ZIP)<Icon name="arrow" size={17} /></button>
              <button className="text-action destructive" type="button" onClick={clearHistory}>Clear Scan History</button>
            </section>
            <section className="surface-card settings-card">
              <h2>About</h2>
              <button className="text-action" type="button" onClick={() => setGuideOpen(true)}>Grading Standards Guide<Icon name="arrow" size={17} /></button>
              <div className="setting-row"><span>App version</span><span className="setting-value">1.0.0</span></div>
            </section>
            {!native && <footer className="app-footer">Android user? <a href={APK_URL}>Download the app (APK)</a>.</footer>}
            {error && <p className="error-message" role="alert">{error}</p>}
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Main navigation">
        {[['scan', 'Scan'], ['history', 'History'], ['stats', 'Stats'], ['settings', 'Settings']].map(([key, label]) => (
          <button key={key} type="button" className={tab === key ? 'nav-item active' : 'nav-item'} onClick={() => { setTab(key); setError('') }}>
            <Icon name={key} size={23} /><span>{label}</span>
          </button>
        ))}
      </nav>

      {heatmapViewer && showResult && (
        <div className="modal-backdrop" role="presentation" onClick={() => setHeatmapViewer('')}>
          <div className="heatmap-modal" role="dialog" aria-modal="true" aria-label={`${heatmapViewer} heatmap`} onClick={(event) => event.stopPropagation()}>
            <div className="modal-heading"><h2>{heatmapViewer === 'front' ? 'Front heatmap' : 'Back heatmap'}</h2><button type="button" aria-label="Close viewer" onClick={() => setHeatmapViewer('')}><Icon name="close" /></button></div>
            <div className="zoomable-heatmap"><div className="zoom-image" style={{ width: `${heatmapZoom * 100}%` }}>{heatmapViewer === 'front'
              ? <Heatmap viewCanvas={photos.front.viewCanvas} cam={camFront} size={DISPLAY_SIZE} opacity={opacity} showHeat={showHeat} />
              : <Heatmap viewCanvas={photos.back.viewCanvas} cam={camBack} size={DISPLAY_SIZE} opacity={opacity} showHeat={showHeat} />}</div></div>
            <div className="zoom-controls"><button type="button" aria-label="Zoom out" disabled={heatmapZoom <= 1} onClick={() => setHeatmapZoom((zoom) => Math.max(1, zoom - 0.25))}>−</button><input aria-label="Heatmap zoom" type="range" min="100" max="250" step="25" value={heatmapZoom * 100} onChange={(event) => setHeatmapZoom(Number(event.target.value) / 100)} /><button type="button" aria-label="Zoom in" disabled={heatmapZoom >= 2.5} onClick={() => setHeatmapZoom((zoom) => Math.min(2.5, zoom + 0.25))}>+</button><span>{Math.round(heatmapZoom * 100)}%</span></div>
            <p>Scroll the image to inspect details · {result.ranking.find((item) => item.index === selectedClass)?.label} focus</p>
          </div>
        </div>
      )}

      {guideOpen && (
        <div className="modal-backdrop" role="presentation" onClick={() => setGuideOpen(false)}>
          <div className="guide-modal" role="dialog" aria-modal="true" aria-labelledby="guide-title" onClick={(event) => event.stopPropagation()}>
            <div className="modal-heading"><h2 id="guide-title">Grading standards</h2><button type="button" aria-label="Close guide" onClick={() => setGuideOpen(false)}><Icon name="close" /></button></div>
            <p><strong>Extra</strong><span>Premium fruit with highly consistent appearance and size.</span></p>
            <p><strong>Class I</strong><span>Good quality fruit with only minor visual variation.</span></p>
            <p><strong>Class II</strong><span>Acceptable fruit that may show more noticeable variation.</span></p>
            <p><strong>Reject</strong><span>Fruit that falls outside the acceptable grading standards.</span></p>
          </div>
        </div>
      )}
    </div>
  )
}
