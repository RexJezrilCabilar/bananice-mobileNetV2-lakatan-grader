import { useEffect, useRef } from 'react'
import ImagePicker from './ImagePicker.jsx'

export default function PhotoSlot({ title, photo, disabled, onPick }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !photo) return
    canvas.width = 448
    canvas.height = 448
    canvas.getContext('2d').drawImage(photo.viewCanvas, 0, 0, 448, 448)
  }, [photo])

  return (
    <section className={`photo-card surface-card ${photo ? 'has-photo' : ''}`}>
      <div className="photo-card-heading">
        <h2>{title}</h2>
        <span className={photo ? 'saved-pill' : 'not-taken-pill'}>{photo ? 'Saved' : 'Not taken yet'}</span>
      </div>
      {photo ? (
        <canvas ref={canvasRef} className="photo-preview" aria-label={`${title} preview`} />
      ) : (
        <div className="photo-dropzone">
          <svg width="35" height="35" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          <span>No photo yet</span>
        </div>
      )}
      <ImagePicker disabled={disabled} onPick={onPick} />
    </section>
  )
}
