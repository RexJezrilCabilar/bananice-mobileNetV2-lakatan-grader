export default function ImagePicker({ disabled, onPick }) {
  function handleChange(event) {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (file) onPick(file)
  }

  return (
    <div className="image-picker">
      <label className={`button button-primary picker-button ${disabled ? 'is-disabled' : ''}`}>
        Take photo
        <input type="file" accept="image/*" capture="environment" disabled={disabled} onChange={handleChange} />
      </label>
      <label className={`button button-secondary picker-button ${disabled ? 'is-disabled' : ''}`}>
        Choose photo
        <input type="file" accept="image/*" disabled={disabled} onChange={handleChange} />
      </label>
    </div>
  )
}
