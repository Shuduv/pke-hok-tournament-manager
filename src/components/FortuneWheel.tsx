import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Shuffle, Trophy } from 'lucide-react'
import { luckyWheelDuration, luckyWheelLabelLayout, luckyWheelReplayRotation, luckyWheelRotation } from '../domain/luckyWheel'
import './fortune-wheel.css'

export type FortuneWheelCandidate = { id: string; name: string }

/** Shared, persisted-result-driven wheel used by BYE and Lucky Loser draws. */
export function FortuneWheel({ title, description, candidates, selectedId, selectedLabel, onDraw, drawEnabled = false, continueLabel, onContinue, onResultReveal, onSpinStart }: {
  title: string
  description: string
  candidates: FortuneWheelCandidate[]
  selectedId: string | null
  selectedLabel: string
  onDraw?: () => void
  drawEnabled?: boolean
  continueLabel?: string
  onContinue?: () => void
  onResultReveal?: () => void
  onSpinStart?: () => void
}) {
  const wheelRef = useRef<HTMLDivElement>(null)
  const lastRotationRef = useRef<number | null>(null)
  const [revealedId, setRevealedId] = useState<string | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [replayToken, setReplayToken] = useState(0)
  const previousSelectionRef = useRef<string | null>(selectedId)
  const revealCallback = useRef(onResultReveal)
  const spinCallback = useRef(onSpinStart)
  revealCallback.current = onResultReveal
  spinCallback.current = onSpinStart
  const selected = candidates.find(candidate => candidate.id === selectedId) ?? null

  useEffect(() => {
    const isReplay = replayToken > 0 && previousSelectionRef.current === selected?.id
    previousSelectionRef.current = selected?.id ?? null
    setRevealedId(null)
    if (!selected || candidates.length <= 1) {
      setSpinning(false)
      if (!selected) lastRotationRef.current = null
      if (selected) { setRevealedId(selected.id); revealCallback.current?.() }
      return
    }
    const wheel = wheelRef.current
    if (!wheel) return
    const startingAngle = isReplay && lastRotationRef.current !== null ? lastRotationRef.current : 0
    const selectedIndex = candidates.findIndex(candidate => candidate.id === selected.id)
    const rotation = isReplay && lastRotationRef.current !== null
      ? luckyWheelReplayRotation(startingAngle, candidates.length, selectedIndex, 5)
      : startingAngle + luckyWheelRotation(candidates.length, selectedIndex, 5)
    const duration = luckyWheelDuration(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    let frame = 0
    setSpinning(duration > 0)
    spinCallback.current?.()
    wheel.getAnimations().forEach(animation => animation.cancel())
    wheel.style.transform = `rotate(${startingAngle}deg)`
    // Let the start angle paint first. This prevents persisted results and React commits
    // from applying the final frame before the browser has displayed the starting frame.
    void wheel.offsetWidth
    frame = requestAnimationFrame(() => {
      const animation = wheel.animate(
        [{ transform: `rotate(${startingAngle}deg)` }, { transform: `rotate(${rotation}deg)` }],
        { duration, easing: 'cubic-bezier(.12,.72,.14,1)', fill: 'forwards' }
      )
      animation.onfinish = () => {
        wheel.style.transform = `rotate(${rotation}deg)`
        lastRotationRef.current = rotation
        setSpinning(false)
        setRevealedId(selected.id)
        revealCallback.current?.()
      }
    })
    return () => { cancelAnimationFrame(frame); wheel.getAnimations().forEach(animation => animation.cancel()) }
  }, [selected?.id, replayToken])

  const colors = ['#07599b', '#15a5ad', '#65bd92', '#f0d780', '#3283a8', '#61c1b6', '#a5cf79', '#e6ac58']
  const labelColors = ['#ffffff', '#062f3c', '#07392c', '#4a3a0c', '#ffffff', '#063b3b', '#263d20', '#49320c']
  const count = Math.max(1, candidates.length)
  const gradient = `conic-gradient(${Array.from({ length: count }, (_, index) => `${colors[index % colors.length]} ${index * 100 / count}% ${(index + 1) * 100 / count}%`).join(',')})`
  const showDraw = Boolean(onDraw && !selectedId)
  const oneOption = candidates.length === 1

  return <section className="fortune-card" aria-label={title}>
    <div className="fortune-heading"><div><span className="fortune-eyebrow">PKE HÖK · SORSOLÁS</span><h3>{title}</h3><p>{description}</p></div><span className="fortune-star" aria-hidden="true">✳</span></div>
    <div className="fortune-content">
      <div className="fortune-wheel-wrap">
        <span className="fortune-pointer" aria-hidden="true" />
        <div ref={wheelRef} className={`fortune-wheel ${spinning ? 'is-spinning' : ''}`} style={{ background: gradient }} role="img" aria-label={`${title}${selected && revealedId === selected.id ? `: ${selected.name}` : ''}`}>
          <svg className="fortune-wheel-labels" viewBox="0 0 260 260" aria-hidden="true" focusable="false">
            {candidates.map((candidate, index) => <line key={`divider-${candidate.id}`} x1="130" y1="130" x2="130" y2="0" transform={`rotate(${index * 360 / count} 130 130)`} stroke="#fff9" strokeWidth="1.4" />)}
            {candidates.map((candidate, index) => {
              const angle = (index + .5) * 360 / count
              const { fontSize, text } = luckyWheelLabelLayout(count, candidate.name || ' ')
              return <g key={candidate.id} transform={`translate(130 130) rotate(${angle})`}>
                <text x="0" y="-76" transform="rotate(-90 0 -76)" textAnchor="middle" dominantBaseline="central" fontSize={fontSize} fontWeight="800" fill={labelColors[index % labelColors.length]}>{text}</text>
              </g>
            })}
          </svg>
          <div className="fortune-hub"><Trophy size={22}/></div>
        </div>
      </div>
      <div className="fortune-candidates"><small>{candidates.length} JOGOSULT CSAPAT</small>{candidates.map((candidate, index) => <div key={candidate.id} className={selected?.id === candidate.id && revealedId === selected.id ? 'is-selected' : ''}><span>{String(index + 1).padStart(2, '0')}</span><b>{candidate.name}</b>{selected?.id === candidate.id && revealedId === selected.id && <em>{selectedLabel}</em>}</div>)}</div>
    </div>
    {showDraw && <button className="primary-button fortune-draw-button" disabled={!drawEnabled || candidates.length === 0} onClick={onDraw}><Shuffle size={17}/> Sorsolás indítása</button>}
    {oneOption && selected && <p className="fortune-automatic">{selectedLabel === 'ERŐNYERŐ' ? 'Egyetlen csapat jogosult az erőnyerőre, ezért automatikusan kijelöltük. Nem történt véletlensorsolás.' : 'Egyetlen csapat jogosult a szerencsés vesztes szerepére, ezért automatikusan kijelöltük. Nem történt véletlensorsolás.'}</p>}
    {selected && revealedId === selected.id && <div className="fortune-result" aria-live="polite"><div><small>{selectedLabel === 'ERŐNYERŐ' ? 'AUTOMATIKUSAN TOVÁBBJUT' : 'VISSZATÉR A VERSENYBE'}</small><strong>{selected.name}</strong><span>{selectedLabel === 'ERŐNYERŐ' ? 'Erőnyerő · nem számít lejátszott mérkőzésnek' : 'Szerencsés vesztes'}</span></div><div className="fortune-result-actions"><button className="secondary-button small" onClick={() => { setRevealedId(null); setReplayToken(value => value + 1) }} disabled={oneOption}><RotateCcw size={14}/> Újrajátszás</button>{continueLabel && onContinue && <button className="primary-button small" onClick={onContinue}>{continueLabel}</button>}</div></div>}
    {selected && revealedId !== selected.id && <div className="fortune-pending" aria-live="polite">A sorsolási eredmény mentve. A kerék megállásáig a nyertes rejtve marad.</div>}
  </section>
}
