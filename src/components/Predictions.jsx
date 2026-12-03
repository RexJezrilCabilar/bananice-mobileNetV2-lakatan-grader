function classSlug(label) {
  return label.toLowerCase().replace(/\s+/g, '-')
}

export default function Predictions({ items, selectedIndex, onSelect }) {
  return (
    <ul className="prediction-list">
      {items.map((item) => {
        const percent = (item.prob * 100).toFixed(1)
        const active = item.index === selectedIndex
        return (
          <li key={item.index}>
            <button
              type="button"
              className={`prediction-row grade-${classSlug(item.label)} ${active ? 'is-selected' : ''}`}
              onClick={() => onSelect(item.index)}
              aria-pressed={active}
            >
              <span className="prediction-heading">
                <span>{item.label}</span>
                <span className="prediction-percent">{percent}%</span>
              </span>
              <span className="prediction-track"><span style={{ width: `${percent}%` }} /></span>
              <span className="prediction-sides"><span>Front {(item.front * 100).toFixed(1)}%</span><span>Back {(item.back * 100).toFixed(1)}%</span></span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
