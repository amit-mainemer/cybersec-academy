import { useEffect, useRef, useState } from 'react'
import { moduleVideo } from '../data/videos.js'

/**
 * Narrated kickoff video for a module: a real incident, then a tour of the lessons.
 * Subtitles are drawn in a bar under the player (readable on phones, never covering
 * the slide); in fullscreen the browser's own caption rendering takes over.
 */
export default function ModuleVideo({ mod }) {
  const v = moduleVideo(mod.id)
  const videoRef = useRef(null)
  const [cue, setCue] = useState('')
  const [cc, setCc] = useState(true)

  useEffect(() => {
    const video = videoRef.current
    const track = video?.textTracks[0]
    if (!track) return
    const native = (on) => { track.mode = on && cc ? 'showing' : 'hidden' }
    const onCue = () => setCue(track.activeCues?.[0]?.text || '')
    const onFs = () => native(document.fullscreenElement === video)
    const onIosBegin = () => native(true)
    const onIosEnd = () => native(false)
    native(false)
    track.addEventListener('cuechange', onCue)
    document.addEventListener('fullscreenchange', onFs)
    video.addEventListener('webkitbeginfullscreen', onIosBegin)
    video.addEventListener('webkitendfullscreen', onIosEnd)
    return () => {
      track.removeEventListener('cuechange', onCue)
      document.removeEventListener('fullscreenchange', onFs)
      video.removeEventListener('webkitbeginfullscreen', onIosBegin)
      video.removeEventListener('webkitendfullscreen', onIosEnd)
    }
  }, [cc, v?.vtt])

  if (!v) return null
  return (
    <figure className="mod-video">
      <div className="mod-video-frame">
        {/* keyed so switching modules swaps the media element; a changed <source> alone doesn't reload */}
        <video key={v.mp4} ref={videoRef} controls playsInline preload="metadata" poster={v.poster}>
          <source src={v.mp4} type="video/mp4" />
          <track kind="subtitles" src={v.vtt} srcLang="en" label="English" default />
        </video>
      </div>
      {cc && <div className="mod-video-cc" aria-live="off">{cue || '\u00a0'}</div>}
      <figcaption>
        <span className="lab-kind">Module kickoff</span>
        <span className="muted">A real incident, then what you'll learn · {v.length}</span>
        <button type="button" className={`cc-btn ${cc ? 'on' : ''}`} onClick={() => setCc((c) => !c)} aria-pressed={cc} title="Subtitles">CC</button>
      </figcaption>
    </figure>
  )
}
